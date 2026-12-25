/* ===================== 0. INDEXEDDB (persistencia + caché) ===================== */
let DBP=null;
function idb(){ if(DBP)return DBP; DBP=new Promise((res,rej)=>{try{const r=indexedDB.open('rangerViewer',1);r.onupgradeneeded=e=>{const db=e.target.result;if(!db.objectStoreNames.contains('capas'))db.createObjectStore('capas',{keyPath:'id'});if(!db.objectStoreNames.contains('tiles'))db.createObjectStore('tiles');if(!db.objectStoreNames.contains('meta'))db.createObjectStore('meta');};r.onsuccess=e=>res(e.target.result);r.onerror=()=>rej(r.error);}catch(e){rej(e);}}); return DBP;}
async function idbGet(store,key){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction(store).objectStore(store).get(key);t.onsuccess=()=>res(t.result);t.onerror=()=>rej(t.error);});}
async function idbAll(store){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction(store).objectStore(store).getAll();t.onsuccess=()=>res(t.result);t.onerror=()=>rej(t.error);});}
async function idbPut(store,val,key){const db=await idb();return new Promise((res,rej)=>{const os=db.transaction(store,'readwrite').objectStore(store);const t=key!==undefined?os.put(val,key):os.put(val);t.onsuccess=()=>res();t.onerror=()=>rej(t.error);});}
async function idbDel(store,key){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction(store,'readwrite').objectStore(store).delete(key);t.onsuccess=()=>res();t.onerror=()=>rej(t.error);});}
async function idbClear(store){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction(store,'readwrite').objectStore(store).clear();t.onsuccess=()=>res();t.onerror=()=>rej(t.error);});}

/* ===================== 1. MAPA + BASES (con caché offline) ===================== */
let rotacionOK=true, map;
try{ map=L.map('mapa',{center:[40.96,-5.66],zoom:8,zoomControl:false,rotate:true,rotateControl:false,touchRotate:true,bearing:0}); if(typeof map.setBearing!=='function')rotacionOK=false; }
catch(e){ rotacionOK=false; map=L.map('mapa',{center:[40.96,-5.66],zoom:8,zoomControl:false}); }
L.control.zoom({position:'topleft'}).addTo(map);

// Capa de teselas que cachea en IndexedDB y funciona sin conexión
const TileOffline=L.TileLayer.extend({
  createTile:function(coords,done){
    const img=document.createElement('img');img.alt='';img.setAttribute('role','presentation');
    const url=this.getTileUrl(coords);
    const key=this.options.cacheName+'/'+coords.z+'/'+coords.x+'/'+coords.y;
    const directo=()=>{img.onload=()=>done(null,img);img.onerror=()=>done(null,img);img.src=url;};
    idbGet('tiles',key).then(blob=>{
      if(blob){img.src=URL.createObjectURL(blob);img.onload=()=>{done(null,img);};return;}
      fetch(url,{mode:'cors'}).then(r=>{if(!r.ok)throw 0;return r.blob();}).then(b=>{idbPut('tiles',b,key).catch(()=>{});img.src=URL.createObjectURL(b);img.onload=()=>done(null,img);}).catch(directo);
    }).catch(directo);
    return img;
  }
});
function tileOff(url,opts){return new TileOffline(url,opts);}

const mtn=tileOff('https://www.ign.es/wmts/mapa-raster?service=WMTS&request=GetTile&version=1.0.0&layer=MTN&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}',{maxZoom:19,cacheName:'mtn',attribution:'© IGN España (MTN)'});
const pnoa=tileOff('https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}',{maxZoom:20,cacheName:'pnoa',attribution:'© IGN España (PNOA)'});
const ignBase=tileOff('https://www.ign.es/wmts/ign-base?service=WMTS&request=GetTile&version=1.0.0&layer=IGNBaseTodo&style=default&format=image/png&tilematrixset=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}',{maxZoom:20,cacheName:'ignbase',attribution:'© IGN España (IGN Base)'});
// Los servidores públicos de OpenStreetMap devuelven una tesela de "Access blocked"
// a esta app: su política prohíbe la descarga masiva que hace el guardado de zona.
// Se usa el callejero de Esri, con la misma cobertura y sin esa restricción.
const osm=tileOff('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,cacheName:'esricalle',attribution:'© Esri · HERE · OpenStreetMap contributors'});
// --- Bases con cobertura europea/mundial ---
const topoEU=tileOff('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',{maxZoom:17,subdomains:'abc',cacheName:'opentopo',attribution:'© OpenTopoMap (CC-BY-SA) · © OpenStreetMap'});
const satEU=tileOff('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,cacheName:'esrisat',attribution:'© Esri, Maxar, Earthstar Geographics'});
const cicloEU=tileOff('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',{maxZoom:18,subdomains:'abc',cacheName:'cyclosm',attribution:'© CyclOSM · © OpenStreetMap'});
const BASES=[{nom:'IGN Base (callejero, España)',capa:ignBase},{nom:'IGN Mapa topográfico (MTN, España)',capa:mtn},{nom:'PNOA Ortofoto (España)',capa:pnoa},{nom:'Callejero Esri (Europa)',capa:osm},{nom:'Topográfico OpenTopoMap (Europa)',capa:topoEU},{nom:'Satélite Esri (Europa)',capa:satEU},{nom:'CyclOSM sendas/ciclismo (Europa)',capa:cicloEU}];
let baseActual=ignBase, baseNom=BASES[0].nom; ignBase.addTo(map);
const listaBases=document.getElementById('lista-bases');
function switchBase(b){map.removeLayer(baseActual);b.capa.addTo(map);baseActual=b.capa;baseNom=b.nom;b.capa.bringToBack();
  // con el zoom bloqueado por encima de lo que da la base, la nueva también estira
  if(typeof SIM!=='undefined'&&SIM.zoom)simZoomBase(SIM.zoom);
  guardarEstado();}
BASES.forEach((b,i)=>{const r=document.createElement('label');r.className='base-opt';r.innerHTML=`<input type="radio" name="base" ${i===0?'checked':''}><span>${b.nom}</span>`;r.dataset.nom=b.nom;r.querySelector('input').addEventListener('change',()=>switchBase(b));listaBases.appendChild(r);});
function seleccionarBase(nom){const b=BASES.find(x=>x.nom===nom);if(!b)return;switchBase(b);const rb=listaBases.querySelector(`[data-nom="${CSS.escape(nom)}"] input`);if(rb)rb.checked=true;}

/* ===================== 2. UTILIDADES + DEGRADADO ===================== */
const PALETA=['#e6194B','#3cb44b','#4363d8','#f58231','#911eb4','#1aa3a3','#f032e6','#9bbf0c','#d4844a','#2f6dd0'];
let colorIdx=0; const nextColor=()=>PALETA[colorIdx++%PALETA.length];
const avisoEl=document.getElementById('aviso');let avTimer=null;
function aviso(t,ms=3500){avisoEl.textContent=t;avisoEl.style.display='block';clearTimeout(avTimer);avTimer=setTimeout(()=>avisoEl.style.display='none',ms);}
function tablaProps(props,titulo){let h='';if(titulo)h+=`<div style="font-weight:700;font-size:14px;margin-bottom:6px;color:#1f4a2b">${titulo}</div>`;const keys=Object.keys(props||{}).filter(k=>{const v=props[k];return v!=null&&String(v).trim()!==''&&k!=='styleUrl'&&k!=='styleHash';});if(!keys.length)h+='<em>Sin información asociada</em>';else{h+='<table style="border-collapse:collapse;width:100%">';for(const k of keys){let v=String(props[k]);if(v.length>400)v=v.slice(0,400)+'…';h+=`<tr><td style="border-bottom:1px solid #eee;padding:3px 6px;font-weight:600;color:#2e6b3e;white-space:nowrap">${k}</td><td style="border-bottom:1px solid #eee;padding:3px 6px">${v}</td></tr>`;}h+='</table>';}return h;}
function geomGlyph(t){if(!t)return '🎯';if(t.includes('Point'))return '🎯';if(t.includes('LineString'))return '〰️';if(t.includes('Polygon'))return '▦';return '🎯';}
function rumbo(a,b){const φ1=a.lat*Math.PI/180,φ2=b.lat*Math.PI/180,Δλ=(b.lng-a.lng)*Math.PI/180;const y=Math.sin(Δλ)*Math.cos(φ2);const x=Math.cos(φ1)*Math.sin(φ2)-Math.sin(φ1)*Math.cos(φ2)*Math.cos(Δλ);return (Math.atan2(y,x)*180/Math.PI+360)%360;}
function fmtDist(m){return m>=1000?(m/1000).toFixed(m>=10000?0:1)+' km':Math.round(m/10)*10+' m';}
// Rampa continua verde -> rojo (colores típicos del perfil)
const RAMP=[[0,[46,125,50]],[0.25,[154,203,58]],[0.5,[231,211,58]],[0.75,[224,142,46]],[1,[210,59,46]]];
function colorRamp(t){t=Math.max(0,Math.min(1,t));for(let i=1;i<RAMP.length;i++){if(t<=RAMP[i][0]){const a=RAMP[i-1],b=RAMP[i];const f=(t-a[0])/((b[0]-a[0])||1);const c=a[1].map((v,j)=>Math.round(v+(b[1][j]-v)*f));return `rgb(${c[0]},${c[1]},${c[2]})`;}}const last=RAMP[RAMP.length-1][1];return `rgb(${last[0]},${last[1]},${last[2]})`;}
function slopeT(s){return Math.max(0,Math.min(1,Math.abs(s)/15));}
// --- Conversión UTM <-> geográficas (WGS84 / ETRS89) ---
const UTM={a:6378137.0,f:1/298.257223563,
 toLatLon:function(e,n,zone,northern){const a=this.a,f=this.f,e2=f*(2-f),k0=0.9996;const e1=(1-Math.sqrt(1-e2))/(1+Math.sqrt(1-e2));const x=e-500000.0;let y=n;if(!northern)y-=10000000.0;const m=y/k0;const mu=m/(a*(1-e2/4-3*e2*e2/64-5*e2*e2*e2/256));const fp=mu+(3*e1/2-27*e1*e1*e1/32)*Math.sin(2*mu)+(21*e1*e1/16-55*e1*e1*e1*e1/32)*Math.sin(4*mu)+(151*e1*e1*e1/96)*Math.sin(6*mu)+(1097*e1*e1*e1*e1/512)*Math.sin(8*mu);const e2p=e2/(1-e2);const C1=e2p*Math.pow(Math.cos(fp),2),T1=Math.pow(Math.tan(fp),2);const R1=a*(1-e2)/Math.pow(1-e2*Math.pow(Math.sin(fp),2),1.5);const N1=a/Math.sqrt(1-e2*Math.pow(Math.sin(fp),2));const D=x/(N1*k0);const lat=fp-(N1*Math.tan(fp)/R1)*(D*D/2-(5+3*T1+10*C1-4*C1*C1-9*e2p)*Math.pow(D,4)/24+(61+90*T1+298*C1+45*T1*T1-3*C1*C1-252*e2p)*Math.pow(D,6)/720);const lon=((zone-1)*6-180+3)+(180/Math.PI)*(D-(1+2*T1+C1)*Math.pow(D,3)/6+(5-2*C1+28*T1-3*C1*C1+8*e2p+24*T1*T1)*Math.pow(D,5)/120)/Math.cos(fp);return {lat:lat*180/Math.PI,lon:lon};},
 fromLatLon:function(lat,lon){const a=this.a,f=this.f,e2=f*(2-f),k0=0.9996;const zone=Math.floor((lon+180)/6)+1;const lonO=((zone-1)*6-180+3)*Math.PI/180;const latR=lat*Math.PI/180,lonR=lon*Math.PI/180;const e2p=e2/(1-e2);const N=a/Math.sqrt(1-e2*Math.pow(Math.sin(latR),2));const T=Math.pow(Math.tan(latR),2);const C=e2p*Math.pow(Math.cos(latR),2);const A=Math.cos(latR)*(lonR-lonO);const M=a*((1-e2/4-3*e2*e2/64-5*e2*e2*e2/256)*latR-(3*e2/8+3*e2*e2/32+45*e2*e2*e2/1024)*Math.sin(2*latR)+(15*e2*e2/256+45*e2*e2*e2/1024)*Math.sin(4*latR)-(35*e2*e2*e2/3072)*Math.sin(6*latR));const easting=k0*N*(A+(1-T+C)*Math.pow(A,3)/6+(5-18*T+T*T+72*C-58*e2p)*Math.pow(A,5)/120)+500000.0;let northing=k0*(M+N*Math.tan(latR)*(A*A/2+(5-T+9*C+4*C*C)*Math.pow(A,4)/24+(61-58*T+T*T+600*C-330*e2p)*Math.pow(A,6)/720));if(lat<0)northing+=10000000.0;return {zone,hemisphere:lat>=0?'N':'S',easting,northing};}
};
const PIN_SVG='<svg width="30" height="40" viewBox="0 0 30 40" xmlns="http://www.w3.org/2000/svg"><path d="M15 39 C15 39 28 22 28 14 A13 13 0 1 0 2 14 C2 22 15 39 15 39 Z" fill="#e2001a" stroke="#fff" stroke-width="2"/><circle cx="15" cy="14" r="4.6" fill="#fff"/></svg>';
const pinIcon=L.divIcon({className:'',html:PIN_SVG,iconSize:[30,40],iconAnchor:[15,40],popupAnchor:[0,-36]});
// Hitos de la ruta: bandera a cuadros sobre círculo verde (inicio) o rojo (fin)
const HITO_VERDE='#2e7d32',HITO_ROJO='#d32f2f';
function hitoIcon(tipo){
  const fin=tipo==='meta';
  const html=`<div style="width:26px;height:26px;border-radius:50%;background:${fin?HITO_ROJO:HITO_VERDE};border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;font-size:13px;line-height:1">🏁</div>`;
  return L.divIcon({className:'',html,iconSize:[26,26],iconAnchor:[13,13],popupAnchor:[0,-14]});
}
// Carteles de cuenta atrás sobre la traza (km que faltan para el final)
const AVISOS_KM=[25,20,10,7,5,4,3,2,1];
function carteIcon(km){
  // el color avisa de la inminencia: rojo el último km, ámbar el final, verde lo demás
  const col=km<=1?'#d32f2f':km<=4?'#e08e2e':km<=10?'#2e7d32':'#2f6dd0';
  const html=`<div style="position:relative;width:56px;height:34px;transform:translateY(-6px)">
    <div style="background:${col};color:#fff;font:700 11px Montserrat,system-ui;text-align:center;
      border:2px solid #fff;border-radius:6px;padding:2px 0;box-shadow:0 1px 4px rgba(0,0,0,.45);line-height:1.15">
      ${km} km<div style="font-size:8px;font-weight:600;opacity:.9">al final</div></div>
    <div style="position:absolute;left:50%;top:100%;width:2px;height:8px;background:#fff;transform:translateX(-50%)"></div>
  </div>`;
  return L.divIcon({className:'',html,iconSize:[56,42],iconAnchor:[28,42]});
}
function emojiIcon(em){return L.divIcon({className:'pt-emoji',html:`<div style="font-size:22px;line-height:24px;text-align:center;width:28px;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.55))">${em}</div>`,iconSize:[28,28],iconAnchor:[14,14],popupAnchor:[0,-12]});}

/* ===================== 3. CURSOR COCHE ===================== */
const COCHE_SVG=`<svg width="54" height="72" viewBox="0 0 60 80" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="cwg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#dfe3df"/><stop offset=".18" stop-color="#ffffff"/><stop offset=".55" stop-color="#ffffff"/><stop offset="1" stop-color="#d9ddd9"/></linearGradient>
<linearGradient id="cgg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1f5e27"/><stop offset=".5" stop-color="#36903d"/><stop offset="1" stop-color="#1f5e27"/></linearGradient>
<linearGradient id="csg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a5562"/><stop offset="1" stop-color="#1d2c34"/></linearGradient>
</defs>
<ellipse cx="30" cy="74" rx="20" ry="5.5" fill="#000" opacity="0.2"/>
<rect x="4" y="3" width="52" height="73" rx="19" fill="url(#cgg)"/>
<rect x="9" y="20" width="6" height="12" rx="3" fill="#1b1b1b"/><rect x="45" y="20" width="6" height="12" rx="3" fill="#1b1b1b"/>
<rect x="9" y="48" width="6" height="12" rx="3" fill="#1b1b1b"/><rect x="45" y="48" width="6" height="12" rx="3" fill="#1b1b1b"/>
<rect x="12" y="6.5" width="36" height="67" rx="15" fill="url(#cwg)" stroke="#b9bdb9" stroke-width="1"/>
<rect x="16.5" y="8.5" width="8" height="3.4" rx="1.7" fill="#fff7cf"/><rect x="35.5" y="8.5" width="8" height="3.4" rx="1.7" fill="#fff7cf"/>
<path d="M9.5 27 q-2.4 1 -1.9 4.4 l3.6 -0.6 z" fill="#eef0ee" stroke="#b9bdb9" stroke-width=".6"/>
<path d="M50.5 27 q2.4 1 1.9 4.4 l-3.6 -0.6 z" fill="#eef0ee" stroke="#b9bdb9" stroke-width=".6"/>
<path d="M16 25 Q30 19.5 44 25 L41 33.5 Q30 30.4 19 33.5 Z" fill="url(#csg)"/>
<path d="M18.5 26.5 Q30 22.8 41.5 26.5 L40.5 29 Q30 26 19.5 29 Z" fill="#ffffff" opacity=".12"/>
<rect x="18" y="34" width="24" height="16.5" rx="4.5" fill="#e3e8e3"/>
<rect x="20" y="37.5" width="20" height="6" rx="2.4" fill="#0f1620"/>
<rect x="20.4" y="37.9" width="9.4" height="5.2" rx="2" fill="#2f7fe0"/>
<rect x="30.2" y="37.9" width="9.4" height="5.2" rx="2" fill="#e23b32"/>
<rect x="22" y="46" width="16" height="2" rx="1" fill="#9aa39d"/>
<path d="M19 51 Q30 55 41 51 L44 60 Q30 64 16 60 Z" fill="url(#csg)"/>
<rect x="16.5" y="68.5" width="8" height="3.6" rx="1.8" fill="#d8302a"/><rect x="35.5" y="68.5" width="8" height="3.6" rx="1.8" fill="#d8302a"/>
<rect x="13" y="33" width="1.4" height="20" rx=".7" fill="#2e7d32" opacity=".5"/><rect x="45.6" y="33" width="1.4" height="20" rx=".7" fill="#2e7d32" opacity=".5"/>
</svg>`;
/* Marcador de posición: disco rojo con flecha y cono que indica hacia dónde te
   desplazas. La flecha apunta al norte en reposo; rotarCoche() la gira al rumbo. */
const POS_SVG=`<svg width="58" height="58" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="pcono" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#e2001a" stop-opacity=".55"/><stop offset="1" stop-color="#e2001a" stop-opacity="0"/></linearGradient>
<radialGradient id="pdisco" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#ff4d4d"/><stop offset="1" stop-color="#c30016"/></radialGradient>
</defs>
<path d="M30 31 L13.5 1 L46.5 1 Z" fill="url(#pcono)"/>
<ellipse cx="30" cy="32.4" rx="15" ry="14.6" fill="#000" opacity=".28"/>
<circle cx="30" cy="30" r="14.6" fill="url(#pdisco)" stroke="#fff" stroke-width="3.6"/>
<path d="M30 19.4 L38.2 39.4 L30 34.3 L21.8 39.4 Z" fill="#fff"/>
</svg>`;
const cocheIcon=L.divIcon({className:'coche-wrap',html:`<div class="coche-glyph">${POS_SVG}</div>`,iconSize:[58,58],iconAnchor:[29,29]});
function iconoActual(){return cocheIcon;}
let coche=null;
function rotarCoche(deg){if(coche&&coche.getElement()){const g=coche.getElement().querySelector('.coche-glyph');if(g)g.style.transform='rotate('+deg+'deg)';}}

/* ===================== 4. CAPAS KMZ/KML ===================== */
const capas={};let capaSeq=0,borrarModo=false;
const listaEl=document.getElementById('lista-capas');
const hudLista=document.getElementById('hud-lista');
function centroFeature(layer){const b=layer.getBounds?layer.getBounds():null;if(b&&b.isValid())return b.getCenter();if(layer.getLatLng)return layer.getLatLng();return null;}
function guardarCapa(id){const c=capas[id];if(!c)return;idbPut('capas',{id,nombre:c.nombre,geojson:c.geojson,color:c.color}).catch(()=>{});}

function añadirCapaGeoJSON(geojson,nombre,opts){
  opts=opts||{};const id=opts.id||('capa_'+(Date.now())+'_'+(capaSeq++));const color=opts.color||nextColor();const persistir=opts.persistir!==false;const fit=opts.fit!==false;
  const items=[];
  const grupo=L.geoJSON(geojson,{
    style:()=>({color,weight:3,opacity:.95,fillColor:color,fillOpacity:.22}),
    pointToLayer:(f,ll)=>{const ic=f.properties&&(f.properties.icono||f.properties.icon);if(esImg(ic))return L.marker(ll,{icon:imgIcon(ic)});return ic?L.marker(ll,{icon:emojiIcon(ic)}):L.circleMarker(ll,{radius:6,color:'#fff',weight:2,fillColor:color,fillOpacity:1});},
    onEachFeature:(f,layer)=>{
      const nom=(f.properties&&(f.properties.name||f.properties.Name))||'Elemento';
      const item={layer,name:nom,type:f.geometry&&f.geometry.type,center:null,color,capaNom:nombre,feature:f};
      item.center=centroFeature(layer);items.push(item);
      layer.bindPopup(tablaProps(f.properties,nom)+'<div style="text-align:right"><button class="del-feat">🗑️ Eliminar elemento</button></div>',{maxWidth:320});
      layer.on('popupopen',ev=>{const b=ev.popup.getElement().querySelector('.del-feat');if(b)b.onclick=()=>eliminarFeature(id,item);});
      layer.on('click',()=>{if(borrarModo)eliminarFeature(id,item);});
    }
  }).addTo(map);
  capas[id]={nombre,grupo,color,visible:true,items,geojson};
  if(fit){const b=grupo.getBounds();if(b&&b.isValid())encuadrar(b);}
  if(persistir)guardarCapa(id);
  renderDerecha();
  return id;
}
function quitarCapa(id){const c=capas[id];if(!c)return;map.removeLayer(c.grupo);delete capas[id];idbDel('capas',id).catch(()=>{});renderDerecha();}
function eliminarFeature(capaId,item){const c=capas[capaId];if(!c)return;c.grupo.removeLayer(item.layer);c.items=c.items.filter(x=>x!==item);map.closePopup();if(!c.items.length){quitarCapa(capaId);}else{c.geojson={type:'FeatureCollection',features:c.items.map(i=>i.feature)};guardarCapa(capaId);renderDerecha();}}
function vaciarMapa(){cerrarPreguntaRutom();pkPintar();for(const id in capas)map.removeLayer(capas[id].grupo);for(const k in capas)delete capas[k];limpiarRuta();currentRoute=null;perfil=null;if(pickMarker){map.removeLayer(pickMarker);pickMarker=null;}pickD=null;if(searchLayer){map.removeLayer(searchLayer);searchLayer=null;}const ctx=cv.getContext('2d');ctx.clearRect(0,0,cv.width,cv.height);document.getElementById('perfil-vacio').style.display='flex';document.getElementById('perfil-stats').textContent='';idbClear('capas').catch(()=>{});renderDerecha();aviso('Mapa vaciado');}

/* ===================== 5. IMPORTAR ===================== */
const fileInput=document.getElementById('file-input');
document.getElementById('btn-importar').addEventListener('click',()=>fileInput.click());
fileInput.addEventListener('change',async e=>{for(const f of Array.from(e.target.files||[])){try{await procesar(f);}catch(err){aviso('Error en '+f.name+': '+err.message,5000);}}fileInput.value='';});
// Atajo propio para los mapas base sin conexión: filtra el diálogo a .mbtiles y .map
const fileMapa=document.getElementById('file-mapa');
document.getElementById('btn-mapa-offline').addEventListener('click',()=>fileMapa.click());
fileMapa.addEventListener('change',async e=>{for(const f of Array.from(e.target.files||[])){try{await procesar(f);}catch(err){aviso('Error en '+f.name+': '+err.message,6000);}}fileMapa.value='';});
// Atajo propio para el rutómetro: filtra el diálogo a PDF y Excel
const fileRutom=document.getElementById('file-rutom');
function pedirRutometro(){cerrarPreguntaRutom();if(rutomBloqueado('cambiarlo por otro'))return;fileRutom.click();}
document.getElementById('btn-importar-rutom').addEventListener('click',pedirRutometro);
fileRutom.addEventListener('change',async e=>{
  const f=(e.target.files||[])[0];
  if(f){try{await procesar(f);}catch(err){aviso('Error en '+f.name+': '+err.message,6000);}}
  fileRutom.value='';
});

/* Tras cargar el track de una etapa, lo siguiente suele ser su rutómetro, así
   que se ofrece en el momento en vez de obligar a abrir el menú. */
let rqTimer=null;
function cerrarPreguntaRutom(){
  clearTimeout(rqTimer);
  document.getElementById('rutask').style.display='none';
}
function preguntarRutometro(nombre){
  if(RUTOM.datos&&RUTOM.datos.length)return;     // ya hay uno cargado
  document.getElementById('rq-ruta').textContent=nombre||'';
  document.getElementById('rutask').style.display='block';
  clearTimeout(rqTimer);
  rqTimer=setTimeout(cerrarPreguntaRutom,20000); // si no contesta, se quita sola
}
document.getElementById('rq-si').addEventListener('click',pedirRutometro);
document.getElementById('rq-no').addEventListener('click',cerrarPreguntaRutom);
function kmlToGeo(s){return toGeoJSON.kml(new DOMParser().parseFromString(s,'text/xml'));}
function gpxToGeo(s){return toGeoJSON.gpx(new DOMParser().parseFromString(s,'text/xml'));}
async function procesar(file){const nombre=file.name.replace(/\.(kmz|kml|gpx)$/i,'');const low=file.name.toLowerCase();
  if(low.endsWith('.json')||low.endsWith('.rvi')){await importarItinerario(file);return;}
  if(low.endsWith('.xlsx')){await importarRutometro(file);return;}
  if(low.endsWith('.pdf')){await importarRutometroPDF(file);return;}
  if(/\.(mbtiles|sqlitedb|sqlite|db)$/i.test(low)){await importarMBTiles(file);return;}
  if(low.endsWith('.map')){await importarMapsforge(file);return;}if(low.endsWith('.kml')||low.endsWith('.gpx')){const txt=await file.text();const gj=low.endsWith('.gpx')?gpxToGeo(txt):kmlToGeo(txt);if(!gj.features||!gj.features.length)throw new Error('Archivo sin geometrías');const id=añadirCapaGeoJSON(gj,nombre,{fit:!low.endsWith('.gpx')});if(low.endsWith('.gpx')&&capas[id]&&capas[id].items.some(it=>it.type&&it.type.includes('LineString'))){verComoRuta(id);aviso('Importado: '+nombre);preguntarRutometro(nombre);return;}aviso('Importado: '+nombre);return;}const zip=await JSZip.loadAsync(await file.arrayBuffer());const kmls=Object.keys(zip.files).filter(n=>/\.kml$/i.test(n));if(!kmls.length)throw new Error('KMZ sin .kml');kmls.sort((a,b)=>(/doc\.kml$/i.test(b)?1:0)-(/doc\.kml$/i.test(a)?1:0));let total=0;for(const kn of kmls){const gj=kmlToGeo(await zip.files[kn].async('string'));if(gj.features&&gj.features.length){añadirCapaGeoJSON(gj,kmls.length>1?`${nombre} · ${kn.split('/').pop()}`:nombre);total+=gj.features.length;}}if(!total)throw new Error('KMZ sin geometrías');aviso('Importado: '+nombre);}
const mapaEl=document.getElementById('mapa');
['dragover','dragenter'].forEach(ev=>mapaEl.addEventListener(ev,e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';}));
mapaEl.addEventListener('drop',async e=>{e.preventDefault();for(const f of Array.from(e.dataTransfer.files||[])){if(/\.(kmz|kml|gpx|xlsx|pdf|json|rvi|mbtiles|sqlitedb|sqlite|db|map)$/i.test(f.name)){try{await procesar(f);}catch(err){aviso('Error: '+err.message,5000);}}}});

/* ===================== 6. POSICIÓN / SEGUIMIENTO ===================== */
let miPos=null,miHeading=0,miSpeed=0,seguir=true,headingUp=false,programatico=false;
const btnRecentrar=document.getElementById('btn-recentrar'),btnBrujula=document.getElementById('btn-brujula');
function setBearing(d){if(rotacionOK){try{map.setBearing(d);}catch(e){}}}
function pintarCoche(ll){if(!coche)coche=L.marker(ll,{icon:iconoActual(),zIndexOffset:1000,interactive:false}).addTo(map);else coche.setLatLng(ll);}
// Modo "seguir ruta": el mapa se centra en tu proyección sobre la traza y se
// orienta en el sentido de la ruta, no en el rumbo del GPS.
let seguirRuta=false;
function puntoEnTraza(){
  if(!seguirRuta||!miPos||!rutaActivaOK())return null;
  const i=idxProgreso(miPos),j=Math.min(i+1,rutaCoords.length-1);
  const rum=j>i?rumbo(rutaCoords[i],rutaCoords[j])
             :(i>0?rumbo(rutaCoords[i-1],rutaCoords[i]):miHeading);
  return {ll:rutaCoords[i],rumbo:rum,desvio:miPos.distanceTo(rutaCoords[i])};
}
function aplicarVista(){
  if(!miPos)return;programatico=true;
  const t=puntoEnTraza();
  const centro=t?t.ll:miPos, rum=t?t.rumbo:miHeading;
  if(headingUp&&rotacionOK){setBearing(-rum);rotarCoche(0);}else{setBearing(0);rotarCoche(miHeading);}
  map.setView(centro,map.getZoom(),{animate:true});
  setTimeout(()=>programatico=false,350);
}
/* Ir al inicio / final de la ruta cargada. Deja de seguir la posición para que
   el mapa no salte de vuelta al siguiente fix del GPS. */
function irAExtremo(alFinal){
  if(!rutaActivaOK()){aviso('No hay ninguna ruta cargada',3000);return null;}
  const ll=alFinal?rutaCoords[rutaCoords.length-1]:rutaCoords[0];
  const total=rutaCum[rutaCum.length-1];
  seguir=false;btnRecentrar.classList.remove('activo');
  map.setView(ll,zoomParaEscala(500),{animate:false});
  aviso(alFinal?('Final de la ruta · PK '+(total/1000).toFixed(2)+' km'):'Inicio de la ruta · PK 0.00 km',3000);
  return ll;
}
document.getElementById('btn-ir-inicio').addEventListener('click',()=>irAExtremo(false));
document.getElementById('btn-ir-final').addEventListener('click',()=>irAExtremo(true));

document.getElementById('btn-seguir-ruta').addEventListener('click',()=>{
  const b=document.getElementById('btn-seguir-ruta');
  if(!seguirRuta&&!rutaActivaOK()){aviso('Necesitas una ruta activa para seguirla',3500);return;}
  seguirRuta=!seguirRuta;b.classList.toggle('activo',seguirRuta);
  if(seguirRuta){
    seguir=true;btnRecentrar.classList.add('activo');
    if(miPos){map.setZoom(zoomParaEscala(500));aplicarVista();}
    aviso('Siguiendo la ruta: el mapa se centra sobre la traza',4000);
  }else aviso('Seguimiento de ruta desactivado',2500);
});
function actualizarPosicion(ll,heading,speedKmh){miPos=ll;if(typeof heading==='number'&&!isNaN(heading))miHeading=heading;if(typeof speedKmh==='number'&&!isNaN(speedKmh))miSpeed=speedKmh;pintarCoche(ll);document.getElementById('pie-coords').textContent=`Lat: ${ll.lat.toFixed(4)} Lng: ${ll.lng.toFixed(4)}`;if(!headingUp)rotarCoche(miHeading);if(seguir)aplicarVista();renderDerecha();if(perfil)dibujarPerfilChart();}
let watchId=null;
function iniciarGPS(){if(!navigator.geolocation){aviso('Geolocalización no disponible');return;}if(watchId!=null)return;watchId=navigator.geolocation.watchPosition(p=>{const ll=L.latLng(p.coords.latitude,p.coords.longitude);let h=miHeading;if(p.coords.heading!=null&&!isNaN(p.coords.heading)&&p.coords.speed>0.5)h=p.coords.heading;else if(miPos)h=rumbo(miPos,ll);const sp=p.coords.speed!=null&&!isNaN(p.coords.speed)?p.coords.speed*3.6:miSpeed;actualizarPosicion(ll,h,sp);},err=>aviso('GPS: '+err.message,4000),{enableHighAccuracy:true,maximumAge:1000,timeout:15000});pintarBotonGPS();}
/* Apagar el GPS: se suelta el watch (que es lo que gasta batería) y se olvida la
   posición. Sin posición no hay distancias que contar ni seguimiento que filtrar,
   así que el itinerario vuelve entero: más vale eso que enseñar un dato viejo. */
function pararGPS(){
  if(watchId!=null){try{navigator.geolocation.clearWatch(watchId);}catch(e){}watchId=null;}
  if(coche){map.removeLayer(coche);coche=null;}
  miPos=null;miSpeed=0;reiniciarProgreso();
  seguir=false;btnRecentrar.classList.remove('activo');
  document.getElementById('pie-coords').textContent='Lat: — Lng: —';
  pintarBotonGPS();pintarBotonStart();
  RUTOM.sig='';renderRutometro();renderDerecha();
  if(siguiendoRuta)rutomPintar();
}
function pintarBotonGPS(){
  const b=document.getElementById('btn-gps');if(!b)return;
  const on=watchId!=null;
  b.classList.toggle('activo',on);
  b.textContent=on?'🛰️':'📵';
  b.title=on?'GPS encendido: pulsa para apagarlo':'GPS apagado: pulsa para encenderlo';
}
document.getElementById('btn-gps').addEventListener('click',()=>{
  if(typeof SIM!=='undefined'&&SIM.on){
    aviso('Estás en el simulador: ciérralo (✕) para volver al GPS real',4500);return;}
  if(watchId!=null){pararGPS();aviso('GPS apagado: la aplicación deja de seguir tu posición',4000);}
  else{iniciarGPS();if(watchId!=null)aviso('GPS encendido: buscando tu posición…',3000);}
});
pintarBotonGPS();
document.getElementById('btn-ubicacion').addEventListener('click',()=>{seguir=true;btnRecentrar.classList.add('activo');if(navigator.geolocation){navigator.geolocation.getCurrentPosition(p=>{actualizarPosicion(L.latLng(p.coords.latitude,p.coords.longitude),miHeading,0);map.setView(miPos,15);iniciarGPS();},e=>aviso('No se pudo obtener la ubicación: '+e.message,4500),{enableHighAccuracy:true,timeout:15000});}cerrarPanel();});
btnRecentrar.addEventListener('click',()=>{seguir=true;btnRecentrar.classList.add('activo');if(miPos){map.setZoom(zoomParaEscala(500));aplicarVista();}else document.getElementById('btn-ubicacion').click();});
btnBrujula.addEventListener('click',()=>{if(!rotacionOK)aviso('El giro del mapa no está disponible en este navegador. Se usa norte-arriba.',4500);headingUp=!headingUp;btnBrujula.classList.toggle('activo',headingUp);aviso(headingUp?'Modo brújula: el mapa gira con tu rumbo':'Modo norte arriba',3000);if(!headingUp)setBearing(0);if(miPos){seguir=true;btnRecentrar.classList.add('activo');aplicarVista();}});
map.on('dragstart zoomstart',()=>{if(!programatico){seguir=false;btnRecentrar.classList.remove('activo');}});

/* ===================== 7. RUTAS (degradado + flechas) ===================== */
let rutaControl=null,rutaLayer=null,currentRoute=null,rutaCoords=[],rutaCum=[];
let perfil=null,rutaVisible=true,searchLayer=null;
function cumul(coords){const c=[0];for(let i=1;i<coords.length;i++)c[i]=c[i-1]+coords[i-1].distanceTo(coords[i]);return c;}
async function asegurarPos(){if(miPos)return miPos;return new Promise((res,rej)=>{if(!navigator.geolocation)return rej(new Error('Sin geolocalización'));navigator.geolocation.getCurrentPosition(p=>{actualizarPosicion(L.latLng(p.coords.latitude,p.coords.longitude),miHeading,0);iniciarGPS();res(miPos);},e=>rej(new Error(e.message)),{enableHighAccuracy:true,timeout:15000});});}
function limpiarRuta(){if(rutaControl){map.removeControl(rutaControl);rutaControl=null;}if(rutaLayer){map.removeLayer(rutaLayer);rutaLayer=null;}rutaVisible=true;const br=document.getElementById('btn-ruta');if(br){br.classList.remove('activo');br.textContent='🛣️';}}

async function crearRutaHacia(destino,nombre){
  aviso('Calculando ruta hacia "'+nombre+'"…',8000);
  try{
    const origen=await asegurarPos();
    limpiarRuta();
    rutaControl=L.Routing.control({waypoints:[origen,destino],router:L.Routing.osrmv1({serviceUrl:'https://router.project-osrm.org/route/v1',profile:'driving'}),lineOptions:{styles:[{opacity:0,weight:0}]},addWaypoints:false,draggableWaypoints:false,fitSelectedRoutes:true,routeWhileDragging:false,show:false,language:'es',createMarker:(i,wp)=>i===0?L.circleMarker(wp.latLng,{radius:0,opacity:0}):L.marker(wp.latLng).bindPopup('Destino: '+nombre)}).addTo(map);
    rutaControl._destNombre=nombre;
    rutaControl.on('routesfound',ev=>{currentRoute=ev.routes[0];rutaCoords=currentRoute.coordinates.map(c=>L.latLng(c.lat,c.lng));reiniciarProgreso();rutaCum=cumul(rutaCoords);dibujarRuta(null);renderDerecha();if(typeof refrescarPK==='function')refrescarPK();cargarPerfil(rutaCoords).then(ok=>{if(ok){dibujarRuta(perfil);dibujarPerfilChart();}}).catch(()=>{});});
    rutaControl.on('routingerror',()=>{limpiarRuta();const ln=[origen,destino];rutaCoords=ln;reiniciarProgreso();rutaCum=cumul(ln);dibujarRuta(null);const km=(origen.distanceTo(destino)/1000).toFixed(2);document.getElementById('px-num').textContent=km+' km';document.getElementById('px-ic').textContent='⬆';document.getElementById('px-sub').textContent='Sin carretera · línea recta a '+nombre;document.getElementById('dest-num').textContent=km;document.getElementById('dest-sub').textContent='línea recta';cargarPerfil(ln).then(ok=>{if(ok){dibujarRuta(perfil);dibujarPerfilChart();}}).catch(()=>{});aviso('Sin ruta por carretera (¿sin conexión?). Distancia recta: '+km+' km',6000);});
    cerrarPanel();
  }catch(e){aviso('No se pudo crear la ruta: '+e.message,5000);}
}
function elevAt(d,p){const a=p.pts;if(d<=a[0].d)return a[0].e;if(d>=a[a.length-1].d)return a[a.length-1].e;for(let i=1;i<a.length;i++){if(a[i].d>=d){const t=(d-a[i-1].d)/((a[i].d-a[i-1].d)||1);return a[i-1].e+(a[i].e-a[i-1].e)*t;}}return a[a.length-1].e;}

// Ruta con degradado continuo (mismos colores que el perfil) + flechas de avance
function dibujarRuta(perfilObj){
  if(rutaLayer)map.removeLayer(rutaLayer);
  rutaLayer=L.layerGroup().addTo(map);
  const coords=rutaCoords;if(coords.length<2)return;
  function sAt(i){const e0=elevAt(rutaCum[i],perfilObj),e1=elevAt(rutaCum[i+1],perfilObj);return (e1-e0)/Math.max(1,(rutaCum[i+1]-rutaCum[i]))*100;}
  L.polyline(coords,{color:'#fff',weight:9,opacity:.6}).addTo(rutaLayer);
  if(!perfilObj){L.polyline(coords,{color:'#2f6dd0',weight:6,opacity:.95,lineCap:'round'}).addTo(rutaLayer);}
  else{
    // segmentos coloreados por pendiente con signo (azul bajada → verde llano → rojo subida)
    let acc=[coords[0]],prevB=Math.round(sAt(0)/1.5);
    for(let i=0;i<coords.length-1;i++){const b=Math.round(sAt(i)/1.5);if(b!==prevB){L.polyline(acc,{color:colorSlope(prevB*1.5),weight:6,opacity:.97,lineCap:'round'}).addTo(rutaLayer);acc=[coords[i]];prevB=b;}acc.push(coords[i+1]);}
    L.polyline(acc,{color:colorSlope(prevB*1.5),weight:6,opacity:.97,lineCap:'round'}).addTo(rutaLayer);
  }
  try{const dec=L.polylineDecorator(coords,{patterns:[{offset:18,repeat:65,symbol:L.Symbol.arrowHead({pixelSize:11,headAngle:55,polygon:false,pathOptions:{stroke:true,color:'#15321f',weight:2.4,opacity:.9}})}]});rutaLayer.addLayer(dec);}catch(e){}
  // marcadores de inicio y fin de la ruta
  const total=rutaCum[rutaCum.length-1]||0;
  L.marker(coords[0],{icon:hitoIcon('salida'),zIndexOffset:900}).bindPopup('<b>Inicio de la ruta</b><br>PK 0.00 km').addTo(rutaLayer);
  L.marker(coords[coords.length-1],{icon:hitoIcon('meta'),zIndexOffset:900}).bindPopup(`<b>Fin de la ruta</b><br>PK ${(total/1000).toFixed(2)} km`).addTo(rutaLayer);
  // carteles de cuenta atrás: solo los que caben en la longitud de la ruta
  for(const km of AVISOS_KM){
    const pk=total-km*1000;
    if(pk<=0)continue;                       // ruta más corta que este aviso
    const ll=puntoEnPK(pk);if(!ll)continue;
    L.marker(ll,{icon:carteIcon(km),zIndexOffset:800})
      .bindPopup(`<b>Quedan ${km} km</b><br>para el final de la ruta<br>PK ${(pk/1000).toFixed(2)} km`)
      .addTo(rutaLayer);
  }
  const br=document.getElementById('btn-ruta');if(br)br.classList.remove('activo');
  if(!rutaVisible)map.removeLayer(rutaLayer);
}

/* perfil de elevación */
function muestrear(coords,n){const cum=cumul(coords);const total=cum[cum.length-1];const out=[];for(let k=0;k<n;k++){const target=total*k/(n-1);let i=1;while(i<cum.length&&cum[i]<target)i++;i=Math.min(i,coords.length-1);const a=coords[i-1],b=coords[i];const seg=cum[i]-cum[i-1];const t=seg>0?(target-cum[i-1])/seg:0;out.push({ll:L.latLng(a.lat+(b.lat-a.lat)*t,a.lng+(b.lng-a.lng)*t),d:target});}return {out,total};}
async function cargarPerfil(coords){
  document.getElementById('perfil-stats').textContent='cargando cotas…';
  try{
    const {out,total}=muestrear(coords,Math.min(100,Math.max(2,coords.length)));
    const lat=out.map(p=>p.ll.lat.toFixed(5)).join(','),lng=out.map(p=>p.ll.lng.toFixed(5)).join(',');
    const res=await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`);
    if(!res.ok)throw new Error('http');
    const j=await res.json();const ele=j.elevation;if(!ele||!ele.length)throw new Error('sin datos');
    const pts=out.map((p,i)=>({d:p.d,e:ele[i],ll:p.ll}));
    let mn=Infinity,mx=-Infinity,asc=0;for(let i=0;i<pts.length;i++){mn=Math.min(mn,pts[i].e);mx=Math.max(mx,pts[i].e);if(i>0&&pts[i].e>pts[i-1].e)asc+=pts[i].e-pts[i-1].e;}
    perfil={pts,total,min:mn,max:mx,asc};vStart=0;vEnd=total;
    if(pickMarker){map.removeLayer(pickMarker);pickMarker=null;}pickD=null;
    document.getElementById('perfil-stats').textContent=`${(total/1000).toFixed(1)} km · ↑ ${Math.round(asc)} m · ${Math.round(mn)}–${Math.round(mx)} m`;
    document.getElementById('perfil-vacio').style.display='none';
    return true;
  }catch(e){document.getElementById('perfil-stats').textContent='perfil no disponible (sin conexión)';document.getElementById('perfil-vacio').style.display='flex';document.getElementById('perfil-vacio').textContent='Sin conexión: la ruta se muestra en azul y el perfil no está disponible.';return false;}
}

const cv=document.getElementById('perfil-cv'),tip=document.getElementById('perfil-tip');
let perfilGeom=null,vStart=0,vEnd=0,hoverMarker=null,pdrag=false,pdragX=0,pdragV=null,pmoved=false;
let pickMarker=null,pickD=null;   // punto fijado al pulsar en la gráfica
function rgb(c){return `rgb(${c[0]},${c[1]},${c[2]})`;}
// Paleta tipo VeloViewer por pendiente con signo: azul (bajada) → verde (llano) → rojo (subida)
const RAMP_S=[[-14,[30,60,210]],[-8,[40,150,225]],[-3,[45,195,170]],[0,[92,198,46]],[3,[200,216,40]],[6,[240,165,42]],[9,[224,96,30]],[14,[214,32,28]]];
function colorSlope(s){const a=RAMP_S;if(s<=a[0][0])return rgb(a[0][1]);if(s>=a[a.length-1][0])return rgb(a[a.length-1][1]);for(let i=1;i<a.length;i++){if(s<=a[i][0]){const t=(s-a[i-1][0])/(a[i][0]-a[i-1][0]);return rgb(a[i-1][1].map((v,j)=>Math.round(v+(a[i][1][j]-v)*t)));}}return rgb(a[a.length-1][1]);}
function niceStep(r){if(r<=0)return 1;const p=Math.pow(10,Math.floor(Math.log10(r)));const n=r/p;let s;if(n<1.5)s=1;else if(n<3)s=2;else if(n<7)s=5;else s=10;return s*p;}
function elevAtD(d){const p=perfil.pts;if(d<=p[0].d)return p[0].e;if(d>=p[p.length-1].d)return p[p.length-1].e;let lo=0,hi=p.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(p[m].d<d)lo=m;else hi=m;}const t=(d-p[lo].d)/((p[hi].d-p[lo].d)||1);return p[lo].e+(p[hi].e-p[lo].e)*t;}
function slopeAtD(d){const p=perfil.pts;let lo=0,hi=p.length-1;if(d<p[0].d)d=p[0].d;if(d>p[hi].d)d=p[hi].d;while(hi-lo>1){const m=(lo+hi)>>1;if(p[m].d<d)lo=m;else hi=m;}return (p[hi].e-p[lo].e)/Math.max(1,(p[hi].d-p[lo].d))*100;}
function roundRect(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}

/* --- Tramos homogéneos de pendiente (estilo VeloViewer): agrupa puntos por
   franja de pendiente y devuelve los más exigentes de la ventana visible --- */
function tramosPendiente(d0,d1){
  const p=perfil.pts;if(!p||p.length<3)return [];
  const bin=s=>Math.max(-10,Math.min(10,Math.round(s/2.5)));
  const runs=[];let ini=null,prevB=null;
  for(let i=0;i<p.length-1;i++){
    const dm=(p[i].d+p[i+1].d)/2;if(p[i+1].d<d0||p[i].d>d1)continue;
    const s=(p[i+1].e-p[i].e)/Math.max(1,(p[i+1].d-p[i].d))*100,b=bin(s);
    if(prevB===null){ini=i;prevB=b;continue;}
    if(b!==prevB){runs.push([ini,i]);ini=i;prevB=b;}
  }
  if(ini!==null)runs.push([ini,p.length-1]);
  const out=[];
  for(const [a,b] of runs){
    const da=Math.max(d0,p[a].d),db=Math.min(d1,p[b].d),len=db-da;
    if(len<60)continue;
    const pend=(elevAtD(db)-elevAtD(da))/Math.max(1,len)*100;
    if(Math.abs(pend)<5)continue;
    out.push({d0:da,d1:db,len,pend,peso:Math.abs(pend)*Math.sqrt(len)});
  }
  return out.sort((x,y)=>y.peso-x.peso);
}

// Escala de color vertical (+/-) a la derecha del gráfico
function dibujarLeyenda(ctx,x,yTop,yBot){
  const w=9,h=yBot-yTop;
  for(let i=0;i<=h;i++){const s=20-(i/h)*40;ctx.fillStyle=colorSlope(s);ctx.fillRect(x,yTop+i,w,1);}
  ctx.strokeStyle='rgba(90,100,95,.55)';ctx.lineWidth=1;ctx.strokeRect(x+.5,yTop+.5,w-1,h-1);
  ctx.font='9px Montserrat,system-ui';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle='#4a554f';
  for(const v of [20,10,0,-10,-20]){const y=yTop+((20-v)/40)*h;ctx.fillText((v>0?'+':'')+v+'%',x+w+2,y);}
}
function dibujarPerfilChart(){
  if(!perfil)return;const wrap=document.getElementById('perfil-wrap');const W=wrap.clientWidth,H=wrap.clientHeight;if(W<10||H<10)return;
  if(vEnd<=vStart){vStart=0;vEnd=perfil.total;}
  const dpr=window.devicePixelRatio||1;cv.width=W*dpr;cv.height=H*dpr;const ctx=cv.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  const padL=46,padR=48,padT=(H>150?44:13),padB=18;const emin=perfil.min,emax=perfil.max,erange=Math.max(1,emax-emin);
  const span=vEnd-vStart;const X=d=>padL+((d-vStart)/span)*(W-padL-padR);const invX=px=>vStart+((px-padL)/(W-padL-padR))*span;const Y=e=>padT+(1-(e-emin)/erange)*(H-padT-padB);
  const x0=padL,x1=W-padR,base=H-padB;
  // barras verticales coloreadas por pendiente
  for(let px=Math.round(x0);px<=x1;px++){const d=invX(px);const e=elevAtD(d);ctx.strokeStyle=colorSlope(slopeAtD(d));ctx.beginPath();ctx.moveTo(px+0.5,base);ctx.lineTo(px+0.5,Y(e));ctx.stroke();}
  // rejilla horizontal + cotas redondas
  ctx.font='10px Montserrat,system-ui';ctx.textBaseline='middle';ctx.lineWidth=1;
  const stepE=niceStep(erange/3);
  for(let ev=Math.ceil((emin+1)/stepE)*stepE;ev<emax;ev+=stepE){const y=Y(ev);ctx.strokeStyle='rgba(110,120,115,.3)';ctx.beginPath();ctx.moveTo(padL,y);ctx.lineTo(x1,y);ctx.stroke();ctx.textAlign='left';ctx.fillStyle='#6a756f';ctx.fillText(Math.round(ev)+' m',2,y);}
  // min/max en negrita
  ctx.fillStyle='#1a1a1a';ctx.font='bold 10.5px Montserrat,system-ui';ctx.textAlign='left';ctx.textBaseline='top';ctx.fillText(Math.round(emax)+' m',2,2);ctx.textBaseline='bottom';ctx.fillText(Math.round(emin)+' m',2,H-2);
  // línea de cota
  ctx.strokeStyle='#111';ctx.lineWidth=1.3;ctx.beginPath();for(let px=x0,st=false;px<=x1;px+=2){const y=Y(elevAtD(invX(px)));if(!st){ctx.moveTo(px,y);st=true;}else ctx.lineTo(px,y);}ctx.stroke();
  // ticks de distancia
  ctx.font='10px Montserrat,system-ui';ctx.textBaseline='bottom';
  const stepD=Math.max(1000,niceStep(span/1000/5)*1000);
  for(let d=Math.ceil(vStart/stepD)*stepD;d<vEnd-stepD*0.3;d+=stepD){const x=X(d);ctx.strokeStyle='rgba(110,120,115,.22)';ctx.beginPath();ctx.moveTo(x,padT);ctx.lineTo(x,base);ctx.stroke();ctx.textAlign='center';ctx.fillStyle='#6a756f';ctx.fillText((d/1000).toFixed(0),x,H-2);}
  ctx.fillStyle='#1a1a1a';ctx.font='bold 10.5px Montserrat,system-ui';ctx.textAlign='left';ctx.fillText((vStart/1000).toFixed(1),padL+1,H-2);ctx.textAlign='right';ctx.fillText((vEnd/1000).toFixed(0)+' km',x1,H-2);
  // etiquetas de tramos exigentes con línea guía (estilo VeloViewer)
  if(padT>30){
    const usados=[];let n=0;
    for(const t of tramosPendiente(vStart,vEnd)){
      if(n>=8)break;
      const dm=(t.d0+t.d1)/2,xm=X(dm);
      if(xm<x0+8||xm>x1-8)continue;
      ctx.font='bold 10px Montserrat,system-ui';
      const t1=(t.pend>0?'+':'')+t.pend.toFixed(1)+'%';
      const t2=t.len>=1000?(t.len/1000).toFixed(2)+' km':Math.round(t.len)+' m';
      const wl=Math.max(ctx.measureText(t1).width,ctx.measureText(t2).width);
      if(usados.some(u=>Math.abs(u-xm)<wl+10))continue;
      usados.push(xm);n++;
      ctx.strokeStyle='rgba(90,100,95,.65)';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(xm+.5,padT-3);ctx.lineTo(xm+.5,Y(elevAtD(dm)));ctx.stroke();
      ctx.textAlign='center';ctx.textBaseline='bottom';
      ctx.fillStyle='#1a1a1a';ctx.fillText(t1,xm,padT-15);
      ctx.font='9px Montserrat,system-ui';ctx.fillStyle='#5a655f';ctx.fillText(t2,xm,padT-5);
    }
  }
  dibujarLeyenda(ctx,x1+9,padT,base);
  // hitos de inicio / fin de la ruta sobre el perfil
  const hito=(d,col,txt,lbl)=>{
    if(d<vStart-1||d>vEnd+1)return;
    const hx=X(d),hy=Y(elevAtD(d));
    ctx.strokeStyle=col;ctx.lineWidth=1.6;ctx.setLineDash([3,3]);
    ctx.beginPath();ctx.moveTo(hx,base);ctx.lineTo(hx,hy);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle=col;ctx.beginPath();ctx.arc(hx,hy,5,0,7);ctx.fill();
    ctx.strokeStyle='#fff';ctx.lineWidth=1.6;ctx.stroke();
    ctx.font='bold 9px Montserrat,system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#fff';ctx.fillText(txt,hx,hy+.5);
    const w=ctx.measureText(lbl).width+8;
    let lx=Math.max(x0+w/2,Math.min(x1-w/2,hx));
    ctx.fillStyle=col;roundRect(ctx,lx-w/2,hy-22,w,13,6);ctx.fill();
    ctx.fillStyle='#fff';ctx.fillText(lbl,lx,hy-15.5);
  };
  hito(0,HITO_VERDE,'I','Inicio');
  hito(perfil.total,HITO_ROJO,'F',(perfil.total/1000).toFixed(1)+' km');
  // punto consultado en Street View
  if(typeof svUltimo!=='undefined'&&svUltimo&&svUltimo.d!=null
     &&svUltimo.d>=vStart&&svUltimo.d<=vEnd){
    const sx=X(svUltimo.d),sy=Y(elevAtD(svUltimo.d));
    ctx.strokeStyle='#2f6dd0';ctx.lineWidth=1.6;ctx.setLineDash([4,3]);
    ctx.beginPath();ctx.moveTo(sx,base);ctx.lineTo(sx,sy);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle='#2f6dd0';ctx.beginPath();ctx.arc(sx,sy,5,0,7);ctx.fill();
    ctx.strokeStyle='#fff';ctx.lineWidth=1.8;ctx.stroke();
    ctx.font='bold 9px Montserrat,system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    const et='SV';const w=ctx.measureText(et).width+9;
    const lx=Math.max(x0+w/2,Math.min(x1-w/2,sx));
    ctx.fillStyle='#2f6dd0';roundRect(ctx,lx-w/2,sy-23,w,13,6);ctx.fill();
    ctx.fillStyle='#fff';ctx.fillText(et,lx,sy-16.5);
  }
  // punto fijado al pulsar en la gráfica (se ve también en el mapa)
  if(pickD!=null&&pickD>=vStart&&pickD<=vEnd){
    const kx=X(pickD),ky=Y(elevAtD(pickD));
    ctx.strokeStyle=HITO_ROJO;ctx.lineWidth=1.8;
    ctx.beginPath();ctx.moveTo(kx,base);ctx.lineTo(kx,ky);ctx.stroke();
    ctx.fillStyle=HITO_ROJO;ctx.beginPath();ctx.arc(kx,ky,5.5,0,7);ctx.fill();
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
    ctx.font='bold 9px Montserrat,system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    const et=(pickD/1000).toFixed(2)+' km';const w=ctx.measureText(et).width+9;
    const lx=Math.max(x0+w/2,Math.min(x1-w/2,kx));
    ctx.fillStyle=HITO_ROJO;roundRect(ctx,lx-w/2,ky-23,w,13,6);ctx.fill();
    ctx.fillStyle='#fff';ctx.fillText(et,lx,ky-16.5);
  }
  // posición actual sobre el perfil, si hay GPS y ruta activa
  if(typeof miPos!=='undefined'&&miPos&&rutaCoords&&rutaCoords.length>=2&&rutaCum.length){
    const dPos=rutaCum[idxProgreso(miPos)];
    if(dPos>=vStart&&dPos<=vEnd){
      // en rojo y algo mayor, igual que en el mini perfil: es dónde estás tú
      const mx2=X(dPos),my2=Y(elevAtD(dPos));
      ctx.strokeStyle='#e2001a';ctx.lineWidth=1.8;
      ctx.beginPath();ctx.moveTo(mx2,base);ctx.lineTo(mx2,my2);ctx.stroke();
      ctx.fillStyle='#e2001a';ctx.beginPath();ctx.arc(mx2,my2,6,0,7);ctx.fill();
      ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
    }
  }
  // pastilla: pendiente media y longitud de la ventana visible
  const avg=span>0?((elevAtD(vEnd)-elevAtD(vStart))/span*100):0;const pill=`${avg>=0?'+':''}${avg.toFixed(1)}%  ·  ${(span/1000).toFixed(1)} km`;
  ctx.font='bold 11px Montserrat,system-ui';const pw=ctx.measureText(pill).width+18,pxm=(x0+x1)/2;
  ctx.fillStyle='rgba(255,255,255,.92)';ctx.strokeStyle='#c9cfca';ctx.lineWidth=1;roundRect(ctx,pxm-pw/2,padT+1,pw,18,9);ctx.fill();ctx.stroke();
  ctx.fillStyle='#1a1a1a';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(pill,pxm,padT+10.5);
  // iconos de los puntos colocados sobre la ruta, en su PK
  try{
    const yTop=padT+19, ih=22;
    const ptsR=[];
    for(const id in capas){const c=capas[id];if(!c.visible)continue;for(const it of c.items){if(!it.type||!it.type.includes('Point')||!it.center)continue;const ic=it.feature&&it.feature.properties&&(it.feature.properties.icono||it.feature.properties.icon);if(!esImg(ic))continue;const k=nearestIdx(it.center);ptsR.push({d:rutaCum[k],id:ic});}}
    ptsR.sort((a,b)=>a.d-b.d);
    for(const pt of ptsR){if(pt.d<vStart||pt.d>vEnd)continue;const xx=X(pt.d);const ey=Y(elevAtD(pt.d));ctx.strokeStyle='rgba(26,26,26,.35)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(xx,yTop+ih);ctx.lineTo(xx,ey);ctx.stroke();ctx.fillStyle='#1a1a1a';ctx.beginPath();ctx.arc(xx,ey,2.6,0,7);ctx.fill();const im=getIconImg(pt.id);if(im&&im.complete&&im.naturalWidth){const iw=ih*im.naturalWidth/im.naturalHeight;ctx.drawImage(im,xx-iw/2,yTop,iw,ih);}}
  }catch(e){}
  // símbolos del rutómetro sobre su punto km (los de un PDF van solo al mapa:
  // son demasiadas señales y aquí no dejarían ver el perfil)
  try{
    if(RUTOM.datos&&RUTOM.datos.length&&RUTOM.origen!=='pdf'){
      const ih=14,yTop=padT+22;
      let ultimoX=-1e9;
      for(const f of RUTOM.datos){
        if(!f.iconos.length)continue;
        const d=rutomKmT(f)*1000;if(d<vStart||d>vEnd)continue;
        const xx=X(d);
        if(xx-ultimoX<ih*0.75)continue;         // mínimo para que no se pisen
        const im=rutomImg(f.iconos[0]);
        if(!(im&&im.complete&&im.naturalWidth))continue;
        ultimoX=xx;
        const ey=Y(elevAtD(d)),iw=ih*im.naturalWidth/im.naturalHeight;
        ctx.strokeStyle='rgba(31,74,43,.5)';ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(xx,yTop+ih);ctx.lineTo(xx,ey);ctx.stroke();
        ctx.fillStyle='#1f4a2b';ctx.beginPath();ctx.arc(xx,ey,2.2,0,7);ctx.fill();
        // fondo claro para que el símbolo no se pierda sobre las barras de color
        ctx.fillStyle='rgba(255,255,255,.9)';
        roundRect(ctx,xx-iw/2-1.5,yTop-1.5,iw+3,ih+3,3);ctx.fill();
        ctx.drawImage(im,xx-iw/2,yTop,iw,ih);
      }
    }
  }catch(e){}
  perfilGeom={X,invX,Y,padL,padR,padB,padT,W,H,base};
}
function overlayPerfil(x){
  if(!perfil||!perfilGeom)return;const d=Math.max(vStart,Math.min(vEnd,perfilGeom.invX(x)));
  let best=perfil.pts[0];for(const pt of perfil.pts){if(Math.abs(pt.d-d)<Math.abs(best.d-d))best=pt;}
  dibujarPerfilChart();const ctx=cv.getContext('2d');const px=perfilGeom.X(best.d),py=perfilGeom.Y(best.e);
  ctx.strokeStyle='#1a1a1a';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(px,perfilGeom.padT);ctx.lineTo(px,perfilGeom.base);ctx.stroke();ctx.fillStyle='#1a1a1a';ctx.beginPath();ctx.arc(px,py,3.6,0,7);ctx.fill();
  // PK recorrido · lo que falta hasta el final · pendiente en ese punto
  const falta=Math.max(0,perfil.total-best.d),s=slopeAtD(best.d);
  const km=v=>(v/1000).toFixed(2);
  tip.style.display='block';tip.style.left=px+'px';tip.style.top=(py-6)+'px';
  tip.textContent=`PK ${km(best.d)} km · faltan ${km(falta)} km · ${s>=0?'+':'−'}${Math.abs(s).toFixed(1)}%`;
  if(best.ll){if(!hoverMarker)hoverMarker=L.circleMarker(best.ll,{radius:7,color:'#1a1a1a',weight:2,fillColor:'#fff',fillOpacity:1}).addTo(map);else hoverMarker.setLatLng(best.ll);}
}
/* Al pulsar en la gráfica se fija ese PK y se lleva el mapa hasta ese punto.
   El marcador se queda puesto (a diferencia del de pasar el ratón por encima);
   se quita pulsándolo en el mapa. */
function marcarPuntoPerfil(d){
  if(!perfil)return;
  let best=null;
  for(const pt of perfil.pts){if(!pt.ll)continue;if(!best||Math.abs(pt.d-d)<Math.abs(best.d-d))best=pt;}
  if(!best){aviso('Ese punto del perfil no tiene coordenadas',3500);return;}
  pickD=best.d;
  const falta=Math.max(0,perfil.total-best.d),s=slopeAtD(best.d),km=v=>(v/1000).toFixed(2);
  const txt=`PK ${km(best.d)} km · ${Math.round(best.e)} m · ${s>=0?'+':'−'}${Math.abs(s).toFixed(1)}% · faltan ${km(falta)} km`;
  if(!pickMarker){
    pickMarker=L.circleMarker(best.ll,{radius:9,color:HITO_ROJO,weight:3,fillColor:'#fff',fillOpacity:1,pane:'markerPane'}).addTo(map);
    pickMarker.on('click',ev=>{L.DomEvent.stop(ev);quitarPuntoPerfil();});
  }else pickMarker.setLatLng(best.ll);
  pickMarker.bindTooltip(txt,{permanent:true,direction:'top',offset:[0,-10],className:'tt-perfil'}).openTooltip();
  if(pickMarker.bringToFront)pickMarker.bringToFront();
  seguir=false;btnRecentrar.classList.remove('activo');
  programatico=true;
  map.setView(best.ll,map.getZoom()>=13?map.getZoom():15,{animate:true});
  setTimeout(()=>{programatico=false;},450);
  dibujarPerfilChart();
}
function quitarPuntoPerfil(){
  if(pickMarker){map.removeLayer(pickMarker);pickMarker=null;}
  pickD=null;if(perfil)dibujarPerfilChart();
}
cv.addEventListener('click',e=>{
  if(!perfil||!perfilGeom||pmoved)return;
  const rect=cv.getBoundingClientRect();const x=e.clientX-rect.left;
  if(x<perfilGeom.padL-6||x>perfilGeom.W-perfilGeom.padR+6)return;   // fuera del área de la gráfica
  marcarPuntoPerfil(Math.max(vStart,Math.min(vEnd,perfilGeom.invX(x))));
});
cv.addEventListener('mousemove',e=>{
  if(!perfil)return;const rect=cv.getBoundingClientRect();const x=e.clientX-rect.left;
  if(pdrag){const span=vEnd-vStart;const dd=-(x-pdragX)/(perfilGeom.W-perfilGeom.padL-perfilGeom.padR)*span;let ns=pdragV[0]+dd,ne=pdragV[1]+dd;if(ns<0){ne-=ns;ns=0;}if(ne>perfil.total){ns-=(ne-perfil.total);ne=perfil.total;}if(ns<0)ns=0;vStart=ns;vEnd=ne;pmoved=true;tip.style.display='none';dibujarPerfilChart();return;}
  overlayPerfil(x);
});
cv.addEventListener('mouseleave',()=>{tip.style.display='none';pdrag=false;if(perfil)dibujarPerfilChart();if(hoverMarker){map.removeLayer(hoverMarker);hoverMarker=null;}});
cv.addEventListener('mousedown',e=>{if(!perfil)return;pdrag=true;pmoved=false;const rect=cv.getBoundingClientRect();pdragX=e.clientX-rect.left;pdragV=[vStart,vEnd];cv.style.cursor='grabbing';});
window.addEventListener('mouseup',()=>{pdrag=false;cv.style.cursor='crosshair';});
cv.addEventListener('wheel',e=>{if(!perfil)return;e.preventDefault();const rect=cv.getBoundingClientRect();const x=e.clientX-rect.left;const dc=perfilGeom?perfilGeom.invX(x):(vStart+vEnd)/2;zoomPerfilA(dc,e.deltaY<0?0.78:1.28);},{passive:false});
cv.addEventListener('dblclick',()=>{if(perfil){vStart=0;vEnd=perfil.total;dibujarPerfilChart();}});
cv.style.cursor='crosshair';
function zoomPerfilA(centro,f){const span=vEnd-vStart;let ns=Math.max(150,Math.min(perfil.total,span*f));let frac=span>0?(centro-vStart)/span:0.5;let s0=centro-frac*ns,s1=s0+ns;if(s0<0){s1-=s0;s0=0;}if(s1>perfil.total){s0-=(s1-perfil.total);s1=perfil.total;}if(s0<0)s0=0;vStart=s0;vEnd=s1;dibujarPerfilChart();}
function zoomPerfil(f){if(perfil)zoomPerfilA((vStart+vEnd)/2,f);}
document.getElementById('pz-in').addEventListener('click',()=>zoomPerfil(0.7));
document.getElementById('pz-out').addEventListener('click',()=>zoomPerfil(1.43));
document.getElementById('pz-reset').addEventListener('click',()=>{if(perfil){vStart=0;vEnd=perfil.total;dibujarPerfilChart();}});

/* ===================== 8. PANEL DERECHO ===================== */
const INS_ARROW={Straight:'⬆',Continue:'⬆',Head:'⬆',StartAt:'⬆',DepartureFromYourLocation:'⬆',SlightRight:'↗',Right:'➡',SharpRight:'↘',SlightLeft:'↖',Left:'⬅',SharpLeft:'↙',TurnAround:'↩',Uturn:'↩',Roundabout:'🔄',EnterRoundabout:'🔄',Roundabout_turn:'🔄',DestinationReached:'🏁',WaypointReached:'🚩'};
function arrowFor(ins){if(!ins)return '⬆';const t=ins.type||'';if(INS_ARROW[t])return INS_ARROW[t];const m=(ins.modifier||'').toLowerCase();if(m.includes('slight right'))return '↗';if(m.includes('sharp right'))return '↘';if(m.includes('right'))return '➡';if(m.includes('slight left'))return '↖';if(m.includes('sharp left'))return '↙';if(m.includes('left'))return '⬅';if(m.includes('uturn'))return '↩';return '⬆';}
// Tipo de maniobra normalizado
function maneuverKind(ins){if(!ins)return 'straight';const t=ins.type||'';if(t==='DestinationReached')return 'arrive';if(t==='WaypointReached')return 'via';if(t==='Head'||t==='StartAt'||t==='DepartureFromYourLocation')return 'depart';if(t.indexOf('Roundabout')>=0)return 'roundabout';if(t==='Straight'||t==='Continue')return 'straight';if(t==='SlightRight')return 'slightR';if(t==='Right'||t==='SharpRight')return 'right';if(t==='SlightLeft')return 'slightL';if(t==='Left'||t==='SharpLeft')return 'left';if(t==='TurnAround'||t==='Uturn')return 'uturn';const m=(ins.modifier||'').toLowerCase();if(m.indexOf('slight right')>=0)return 'slightR';if(m.indexOf('right')>=0)return 'right';if(m.indexOf('slight left')>=0)return 'slightL';if(m.indexOf('left')>=0)return 'left';if(m.indexOf('uturn')>=0)return 'uturn';return 'straight';}
// Símbolo de rotonda (anillo negro con 3 flechas) para el triángulo de peligro
function roundaboutSym(cx,cy,r){
  let s=`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#111" stroke-width="1.9"/>`;
  for(const ang of [-90,30,150]){
    const a=ang*Math.PI/180, td=(ang+90)*Math.PI/180;
    const px=cx+r*Math.cos(a), py=cy+r*Math.sin(a);
    const tx=Math.cos(td), ty=Math.sin(td), nx=Math.cos(a), ny=Math.sin(a);
    const hl=3.4, hw=2.2;
    const tip=[px+tx*hl,py+ty*hl], b1=[px-tx*0.5+nx*hw,py-ty*0.5+ny*hw], b2=[px-tx*0.5-nx*hw,py-ty*0.5-ny*hw];
    s+=`<polygon points="${tip[0].toFixed(2)},${tip[1].toFixed(2)} ${b1[0].toFixed(2)},${b1[1].toFixed(2)} ${b2[0].toFixed(2)},${b2[1].toFixed(2)}" fill="#111"/>`;
  }
  return s;
}
// Señal de tráfico por maniobra
function signoSVG(kind,size){
  size=size||28;
  const wrap=s=>`<svg width="${size}" height="${size}" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
  // Señales reales solicitadas: giro obligatorio (disco azul) y rotonda (triángulo de peligro)
  if(kind==='left'||kind==='right'){
    const arr=kind==='left'
      ?'<path d="M7.3 14 L14 7.7 L14 11.4 L20.7 11.4 L20.7 16.6 L14 16.6 L14 20.3 Z" fill="#fff"/>'
      :'<path d="M20.7 14 L14 7.7 L14 11.4 L7.3 11.4 L7.3 16.6 L14 16.6 L14 20.3 Z" fill="#fff"/>';
    return wrap(`<circle cx="14" cy="14" r="12.6" fill="#1f7fd6" stroke="#d8e8f6" stroke-width="1.3"/>`+arr);
  }
  if(kind==='roundabout'){
    return wrap(`<path d="M14 3 L25.6 24.4 L2.4 24.4 Z" fill="#fff" stroke="#e2001a" stroke-width="3" stroke-linejoin="round"/>`+roundaboutSym(14,16.8,4.3));
  }
  let bg='#1565c0',inner='';
  const a=(d,head)=>`<path d="${d}" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`+(head?`<polygon points="${head}" fill="#fff"/>`:'');
  switch(kind){
    case 'straight': inner=a('M14 22 L14 12','14,5 8.5,13 19.5,13');break;
    case 'slightR': inner=a('M11.5 22 L11.5 16 L16 11','22.5,6 14,7 18,15');break;
    case 'slightL': inner=a('M16.5 22 L16.5 16 L12 11','5.5,6 14,7 10,15');break;
    case 'uturn': inner=a('M9.5 22 L9.5 13 C9.5 6.5 18.5 6.5 18.5 13 L18.5 16','18.5,22.5 13,14.5 24,14.5');break;
    case 'depart': bg='#2e7d32';inner=`<polygon points="14,7.5 20.5,20.5 7.5,20.5" fill="#fff"/>`;break;
    case 'via': bg='#e08e2e';inner=`<circle cx="14" cy="14" r="4.6" fill="none" stroke="#fff" stroke-width="3"/>`;break;
    case 'arrive': bg='#1a1a1a';inner=`<rect x="9" y="5.5" width="2.3" height="17.5" rx="1" fill="#fff"/><rect x="11" y="6.5" width="10.5" height="8.4" fill="#fff"/><rect x="11" y="6.5" width="2.6" height="2.8" fill="#1a1a1a"/><rect x="16.2" y="6.5" width="2.6" height="2.8" fill="#1a1a1a"/><rect x="13.6" y="9.3" width="2.6" height="2.8" fill="#1a1a1a"/><rect x="18.8" y="9.3" width="2.6" height="2.8" fill="#1a1a1a"/><rect x="11" y="12.1" width="2.6" height="2.8" fill="#1a1a1a"/><rect x="16.2" y="12.1" width="2.6" height="2.8" fill="#1a1a1a"/>`;break;
    default: inner=a('M14 22 L14 12','14,5 8.5,13 19.5,13');
  }
  return wrap(`<rect x="1.5" y="1.5" width="25" height="25" rx="7.5" fill="${bg}"/>${inner}`);
}
function brujulaEs(d){const M={N:'norte',NE:'noreste',E:'este',SE:'sureste',S:'sur',SW:'suroeste',SO:'suroeste',W:'oeste',O:'oeste',NW:'noroeste',NO:'noroeste'};return M[(d||'').toUpperCase()]||'';}
function ordinalEs(n){const O={1:'1ª',2:'2ª',3:'3ª',4:'4ª',5:'5ª',6:'6ª',7:'7ª',8:'8ª'};return O[n]||(n+'ª');}
function textoEs(ins){if(!ins)return 'Continúa';const via=ins.road&&String(ins.road).trim()?String(ins.road).trim():'';const porVia=via?(' por '+via):'';const enVia=via?(' en '+via):'';const dir=brujulaEs(ins.direction);switch(ins.type){case 'Head':case 'StartAt':case 'DepartureFromYourLocation':return 'Comienza la ruta'+(dir?(' dirección '+dir):'')+porVia;case 'Continue':case 'Straight':return 'Continúa recto'+porVia;case 'SlightRight':return 'Gira ligeramente a la derecha'+enVia;case 'Right':return 'Gira a la derecha'+enVia;case 'SharpRight':return 'Gira cerrado a la derecha'+enVia;case 'SlightLeft':return 'Gira ligeramente a la izquierda'+enVia;case 'Left':return 'Gira a la izquierda'+enVia;case 'SharpLeft':return 'Gira cerrado a la izquierda'+enVia;case 'TurnAround':case 'Uturn':return 'Cambia de sentido'+porVia;case 'Roundabout':case 'EnterRoundabout':case 'Roundabout_turn':return 'En la rotonda, toma la '+ordinalEs(ins.exit||1)+' salida'+porVia;case 'Fork':{const m=(ins.modifier||'').toLowerCase();return 'En la bifurcación, mantente a la '+(m.includes('left')?'izquierda':'derecha')+porVia;}case 'Merge':return 'Incorpórate'+porVia;case 'OnRamp':case 'EnterHighway':return 'Toma la incorporación'+porVia;case 'OffRamp':return 'Toma la salida'+porVia;case 'EndOfRoad':{const m=(ins.modifier||'').toLowerCase();return 'Al final de la vía, gira a la '+(m.includes('left')?'izquierda':'derecha')+enVia;}case 'WaypointReached':return 'Punto de paso alcanzado';case 'DestinationReached':return 'Has llegado a tu destino';}const m=(ins.modifier||'').toLowerCase();if(m.includes('slight right'))return 'Gira ligeramente a la derecha'+enVia;if(m.includes('sharp right'))return 'Gira cerrado a la derecha'+enVia;if(m.includes('right'))return 'Gira a la derecha'+enVia;if(m.includes('slight left'))return 'Gira ligeramente a la izquierda'+enVia;if(m.includes('sharp left'))return 'Gira cerrado a la izquierda'+enVia;if(m.includes('left'))return 'Gira a la izquierda'+enVia;if(m.includes('uturn'))return 'Cambia de sentido'+porVia;if(m.includes('straight'))return 'Continúa recto'+porVia;return 'Continúa'+porVia;}
function nearestIdx(ll){let bi=0,bd=Infinity;for(let i=0;i<rutaCoords.length;i++){const d=ll.distanceTo(rutaCoords[i]);if(d<bd){bd=d;bi=i;}}return bi;}

/* Progreso sobre la ruta. No vale con el vértice más cercano de toda la traza:
   si la ruta se cruza consigo misma (circuitos finales, ida y vuelta) dos pasadas
   pueden quedar a pocos metros y unos metros de error de GPS harían saltar el
   contador de un extremo a otro de la etapa. Se busca en una ventana alrededor
   de por dónde íbamos, y solo se relocaliza globalmente si nos hemos salido. */
let progresoIdx=null;
const PROG_VENTANA=2500;   // metros de traza a cada lado
const PROG_CORREDOR=200;   // separación máxima para dar por bueno el tramo local
function rangoPorDistancia(dCentro){
  const lo=dCentro-PROG_VENTANA, hi=dCentro+PROG_VENTANA;
  let a=0,b=rutaCum.length-1;
  while(a<b){const m=(a+b)>>1;if(rutaCum[m]<lo)a=m+1;else b=m;}
  let c=a,d=rutaCum.length-1;
  while(c<d){const m=(c+d+1)>>1;if(rutaCum[m]>hi)d=m-1;else c=m;}
  return [a,c];
}
function idxProgreso(ll){
  if(!rutaActivaOK()||!ll)return 0;
  if(progresoIdx!=null&&progresoIdx<rutaCoords.length){
    const [a,b]=rangoPorDistancia(rutaCum[progresoIdx]);
    let bi=-1,bd=Infinity;
    for(let i=a;i<=b;i++){const d=ll.distanceTo(rutaCoords[i]);if(d<bd){bd=d;bi=i;}}
    if(bi>=0&&bd<=PROG_CORREDOR){progresoIdx=bi;return bi;}
  }
  progresoIdx=nearestIdx(ll);     // primera posición o nos hemos ido de la ruta
  return progresoIdx;
}
function reiniciarProgreso(){progresoIdx=null;}
function renderDerecha(){if(currentRoute&&!currentRoute.directa)renderInstrucciones();else renderCercanos();renderHudCapas();actualizarRutometro();}
let hudCapasSig='';
function renderHudCapas(){
  const cont=document.getElementById('hud-capas'),tit=document.getElementById('hud-capas-tit');
  const ids=Object.keys(capas);const sig=ids.map(id=>id+(capas[id].visible?'1':'0')).join('|')+'#'+ids.map(id=>capas[id].nombre).join('|');
  if(sig===hudCapasSig)return;hudCapasSig=sig;
  if(!ids.length){tit.style.display='none';cont.innerHTML='';return;}
  tit.style.display='block';cont.innerHTML='';
  ids.forEach(id=>{const c=capas[id];const tieneLinea=c.items.some(it=>it.type&&it.type.includes('LineString'));const row=document.createElement('div');row.className='capa-row';
    row.innerHTML=`<div class="cr-top"><input type="checkbox" ${c.visible?'checked':''} style="accent-color:${c.color}"><span class="cr-sw" style="background:${c.color}"></span><span class="cr-name" title="${c.nombre}">${c.nombre}</span></div><div class="cr-acts"><button data-a="zoom" title="Ver">🔍</button>${tieneLinea?'<button data-a="directa" title="Ver como ruta (perfil)">📈</button>':''}<button data-a="kmz" title="Exportar KMZ">⬇️</button><button data-a="del" title="Quitar">🗑️</button></div>`;
    const chk=row.querySelector('input');
    chk.addEventListener('change',()=>{if(chk.checked){c.grupo.addTo(map);c.visible=true;}else{map.removeLayer(c.grupo);c.visible=false;}hudCapasSig='';});
    row.querySelector('.cr-name').addEventListener('click',()=>{const b=c.grupo.getBounds&&c.grupo.getBounds();if(b&&b.isValid())encuadrar(b);});
    row.querySelectorAll('.cr-acts button').forEach(btn=>btn.addEventListener('click',()=>{const a=btn.dataset.a;if(a==='zoom'){const b=c.grupo.getBounds&&c.grupo.getBounds();if(b&&b.isValid())encuadrar(b);}else if(a==='directa'){verComoRuta(id);}else if(a==='kmz'){descargarKMZ(c.geojson,c.nombre);aviso('Exportado KMZ: '+c.nombre,4000);}else if(a==='del'){quitarCapa(id);}}));
    cont.appendChild(row);
  });
}
// Mostrar una capa de línea/track (p. ej. GPX) directamente como ruta con degradado y perfil
function verComoRuta(id){
  const c=capas[id];if(!c)return;let lls=null;
  for(const it of c.items){if(it.type&&it.type.includes('LineString')&&it.layer.getLatLngs){let l=it.layer.getLatLngs();while(Array.isArray(l[0]))l=l[0];if(l.length>1){lls=l.map(p=>L.latLng(p.lat,p.lng));break;}}}
  if(!lls){aviso('Esta capa no contiene una línea o track.',4000);return;}
  limpiarRuta();
  rutaCoords=lls;reiniciarProgreso();rutaCum=cumul(lls);if(typeof refrescarPK==='function')refrescarPK();
  currentRoute={coordinates:lls.map(ll=>({lat:ll.lat,lng:ll.lng})),summary:{totalDistance:rutaCum[rutaCum.length-1],totalTime:0},instructions:[],directa:true,nombre:c.nombre,capaId:id};
  dibujarRuta(null);
  const bb=c.grupo.getBounds();if(bb&&bb.isValid())encuadrar(bb);
  cargarPerfil(lls).then(ok=>{if(ok){dibujarRuta(perfil);dibujarPerfilChart();}}).catch(()=>{});
  // si ya había rutómetro, sus puntos se sitúan sobre esta traza
  if(RUTOM.datos&&RUTOM.datos.length){rutomPintar();rutomReguardar();}
  pkPintar();   // las marcas de km se rehacen para la traza nueva
  renderDerecha();
  aviso('Mostrando como ruta: '+c.nombre,4000);
}
function renderInstrucciones(){
  document.getElementById('hud-lista-tit').textContent='Próximas indicaciones';
  const ins=currentRoute.instructions||[];const traveled=miPos?rutaCum[idxProgreso(miPos)]:0;
  const lista=ins.map(it=>{const idx=Math.min(it.index!=null?it.index:0,rutaCum.length-1);return {it,cum:rutaCum[idx]};}).filter(o=>o.cum>=traveled-30);
  const prox=lista.slice(0,5);
  if(prox.length){const a=prox[0];const rem=Math.max(0,a.cum-traveled);const pxic=document.getElementById('px-ic');pxic.style.background='transparent';pxic.style.padding='0';pxic.innerHTML=signoSVG(maneuverKind(a.it),32);document.getElementById('px-num').textContent=fmtDist(rem);document.getElementById('px-sub').textContent=textoEs(a.it);}
  const tot=currentRoute.summary?currentRoute.summary.totalDistance:rutaCum[rutaCum.length-1];const remTot=Math.max(0,tot-traveled);document.getElementById('dest-num').textContent=(remTot/1000).toFixed(1);
  if(currentRoute.summary){const frac=tot>0?remTot/tot:0;document.getElementById('dest-sub').textContent=Math.round(currentRoute.summary.totalTime*frac/60)+' min · '+(rutaControl?rutaControl._destNombre:'destino');}
  hudLista.innerHTML='';if(!prox.length){hudLista.innerHTML='<div class="hud-vacio">Has llegado al destino.</div>';return;}
  prox.forEach((o,k)=>{const rem=Math.max(0,o.cum-traveled);const row=document.createElement('div');row.className='poi';row.innerHTML=`<div class="poi-ic" style="background:transparent;padding:0">${signoSVG(maneuverKind(o.it),28)}</div><div class="poi-tx"><div class="n">${textoEs(o.it)}</div><div class="s">${o.it.road?o.it.road:''}</div></div><div class="poi-val">${fmtDist(rem)}</div>`;const idx=o.it.index!=null?o.it.index:0;const ll=rutaCoords[Math.min(idx,rutaCoords.length-1)];row.addEventListener('click',()=>{seguir=false;btnRecentrar.classList.remove('activo');if(ll)map.setView(ll,16);});hudLista.appendChild(row);});
}
function renderCercanos(){
  const directa=currentRoute&&currentRoute.directa;
  document.getElementById('hud-lista-tit').textContent='Elementos cercanos';
  const pxic0=document.getElementById('px-ic');
  if(directa){const tot=currentRoute.summary?currentRoute.summary.totalDistance:rutaCum[rutaCum.length-1];
    // descuenta lo ya recorrido: sin posición GPS aún, faltan los km totales
    const rec=miPos?rutaCum[idxProgreso(miPos)]:0,rest=Math.max(0,tot-rec);
    // "Próxima indicación" = siguiente punto del itinerario en el sentido de la marcha
    const sig=proximoPunto();
    if(sig){
      const km=sig.rest/1000;
      pxic0.style.background='#fff';pxic0.style.padding='0';
      pxic0.innerHTML=sig.p.iconos.length
        ? `<img src="${sig.p.iconos[0]}" style="max-width:24px;max-height:24px">`
        : '<span style="color:#1f4a2b;font-size:15px">•</span>';
      document.getElementById('px-num').textContent=km<1?Math.round(km*1000)+' m':km.toFixed(1)+' km';
      document.getElementById('px-sub').textContent=(sig.p.texto||'Punto').slice(0,46);
    }else{
      pxic0.style.background=HITO_VERDE;pxic0.style.padding='';pxic0.innerHTML='🏁';
      document.getElementById('px-num').textContent=(tot/1000).toFixed(1)+' km';
      document.getElementById('px-sub').textContent='Ruta: '+currentRoute.nombre;
    }
    document.getElementById('dest-num').textContent=(rest/1000).toFixed(1);
    document.getElementById('dest-sub').textContent=miPos?`quedan · ${(rec/1000).toFixed(1)} de ${(tot/1000).toFixed(1)} km`:'recorrido GPX';}
  else{document.getElementById('px-num').textContent='—';pxic0.style.background='var(--azul)';pxic0.style.padding='';pxic0.innerHTML='⬆';document.getElementById('px-sub').textContent='sin ruta activa';document.getElementById('dest-num').textContent='—';document.getElementById('dest-sub').textContent='—';}
  const ref=miPos||map.getCenter();const hayRuta=rutaCoords&&rutaCoords.length>=2;const posD=hayRuta?(miPos?rutaCum[idxProgreso(miPos)]:0):0;
  const items=[];for(const id in capas){if(!capas[id].visible)continue;for(const it of capas[id].items){if(!it.center||!it.type||!it.type.includes('Point'))continue;let along=null;if(hayRuta){const k=nearestIdx(it.center);along=rutaCum[k]-posD;}items.push({...it,along,dStraight:ref.distanceTo(it.center)});}}
  const orden=items.sort((a,b)=>{const aa=a.along!=null,ba=b.along!=null;if(aa&&ba){const ka=a.along>=0?0:1,kb=b.along>=0?0:1;if(ka!==kb)return ka-kb;return a.along>=0?(a.along-b.along):(b.along-a.along);}if(aa!==ba)return aa?-1:1;return a.dStraight-b.dStraight;});
  if(!orden.length){
    // con un rutómetro cargado esta sección sobra: él hace de elementos cercanos
    const soloRutom=!!(RUTOM&&RUTOM.datos);
    document.getElementById('hud-lista-tit').style.display=soloRutom?'none':'';
    hudLista.innerHTML=soloRutom?'':'<div class="hud-vacio">Importa archivos o crea una ruta para ver elementos.</div>';
    return;}
  document.getElementById('hud-lista-tit').style.display='';
  hudLista.innerHTML='';orden.slice(0,60).forEach(it=>{let txt;if(it.along!=null){const km=Math.abs(it.along)/1000;txt=(it.along>=0?'↑ ':'↓ ')+(km>=10?km.toFixed(0):km.toFixed(1));}else{const km=it.dStraight/1000;txt=(km>=10?km.toFixed(0):km.toFixed(1));}const ic=it.feature&&it.feature.properties&&(it.feature.properties.icono||it.feature.properties.icon);const sym=esImg(ic)?`<img src="${IMG_BY_ID[ic].url}" style="height:22px;display:block;margin:auto">`:(ic||geomGlyph(it.type));const row=document.createElement('div');row.className='poi';row.innerHTML=`<div class="poi-ic" style="background:${ic?'transparent':it.color};font-size:${ic?'19px':'15px'}">${sym}</div><div class="poi-tx"><div class="n" title="${it.name}">${it.name}</div><div class="s">${it.capaNom}</div></div><div class="poi-val">${txt}<small>km</small></div>`;row.addEventListener('click',()=>{const b=it.layer.getBounds?it.layer.getBounds():null;if(b&&b.isValid())encuadrar(b);else{seguir=false;btnRecentrar.classList.remove('activo');map.setView(it.center,15);}it.layer.openPopup&&it.layer.openPopup();});hudLista.appendChild(row);});
}
function encuadrar(bounds){seguir=false;btnRecentrar.classList.remove('activo');programatico=true;map.fitBounds(bounds,{padding:[60,60],maxZoom:16});setTimeout(()=>programatico=false,400);}

/* ===================== 9. OFFLINE: estado + descarga de zona ===================== */
function setEstado(){const el=document.getElementById('estado-con');const on=navigator.onLine;el.className=on?'on':'off';el.textContent=on?'● en línea':'● sin conexión';}
window.addEventListener('online',setEstado);window.addEventListener('offline',setEstado);setEstado();
document.getElementById('btn-guardar-zona').addEventListener('click',guardarZona);
async function guardarZona(){
  if(!navigator.onLine){aviso('Necesitas conexión para descargar la zona.',4000);return;}
  const b=map.getBounds();const z0=Math.round(map.getZoom());const zs=[z0,z0+1,z0+2].filter(z=>z<=(baseActual.options.maxZoom||19));
  const tpl=baseActual._url, cacheName=baseActual.options.cacheName;
  const jobs=[];for(const z of zs){const nw=map.project(b.getNorthWest(),z).divideBy(256).floor();const se=map.project(b.getSouthEast(),z).divideBy(256).floor();for(let x=nw.x;x<=se.x;x++)for(let y=nw.y;y<=se.y;y++)jobs.push({x,y,z});}
  if(jobs.length>2500){aviso('Zona demasiado grande ('+jobs.length+' teselas). Acércate un poco.',5000);return;}
  aviso('Descargando '+jobs.length+' teselas para uso sin conexión…',4000);let ok=0,err=0;
  for(const j of jobs){const key=cacheName+'/'+j.z+'/'+j.x+'/'+j.y;try{const ya=await idbGet('tiles',key);if(ya){ok++;continue;}}catch(e){}const url=tpl.replace('{z}',j.z).replace('{y}',j.y).replace('{x}',j.x).replace('{s}','a');try{const r=await fetch(url,{mode:'cors'});if(r.ok){await idbPut('tiles',await r.blob(),key);ok++;}else err++;}catch(e){err++;}if((ok+err)%30===0)aviso('Guardando zona… '+(ok+err)+'/'+jobs.length,2000);}
  aviso('Zona guardada: '+ok+' teselas disponibles sin conexión'+(err?(' ('+err+' no disponibles)'):''),6000);
}

/* ===================== 10. BORRAR / PANTALLA COMPLETA / ESCALA / UI ===================== */
const btnBorrar=document.getElementById('btn-borrar');
btnBorrar.addEventListener('click',()=>{borrarModo=!borrarModo;btnBorrar.classList.toggle('activo',borrarModo);mapaEl.classList.toggle('borrar',borrarModo);aviso(borrarModo?'Modo borrar activo: pulsa un elemento del mapa para eliminarlo.':'Modo borrar desactivado',3500);});
document.getElementById('btn-vaciar').addEventListener('click',()=>{if(confirm('¿Borrar todas las capas y rutas del mapa?'))vaciarMapa();});

/* Quitar la etapa en curso —su track y su rutómetro— sin tocar el resto de
   capas importadas, que es lo que hace falta al pasar de una etapa a otra. */
function quitarEtapa(){
  if(RUTOM.capa){map.removeLayer(RUTOM.capa);RUTOM.capa=null;}
  RUTOM.datos=null;RUTOM.nombre='';RUTOM.origen='';RUTOM.desfase=0;
  rutomOlvidar();   // la etapa se va entera: también su copia guardada
  cerrarPreguntaRutom();
  const id=currentRoute&&currentRoute.capaId;
  if(id!=null&&capas[id])quitarCapa(id);
  limpiarRuta();currentRoute=null;perfil=null;rutaCoords=[];rutaCum=[];
  pkPintar();
  const ctx=cv.getContext('2d');ctx.clearRect(0,0,cv.width,cv.height);
  document.getElementById('perfil-vacio').style.display='flex';
  document.getElementById('perfil-stats').textContent='';
  renderRutometro();renderDerecha();
  aviso('Track y rutómetro eliminados',3500);
}
document.getElementById('btn-quitar-etapa').addEventListener('click',()=>{
  if(!RUTOM.datos&&!rutaActivaOK()){aviso('No hay ningún track ni rutómetro cargado',3500);return;}
  if(rutomBloqueado('quitar la etapa'))return;
  if(confirm('¿Quitar el track de la etapa y su rutómetro?'))quitarEtapa();
});
// vindRanger: se abre en otra pestaña para no perder el mapa que tengas cargado
document.getElementById('btn-vindranger').addEventListener('click',()=>{
  window.open('https://rangerbyte.github.io/vindranger_1.0','_blank','noopener');
  cerrarPanel();
});
const btnFs=document.getElementById('btn-fs');
btnFs.addEventListener('click',()=>{const el=document.getElementById('app');if(!document.fullscreenElement){(el.requestFullscreen||el.webkitRequestFullscreen||function(){}).call(el);}else{(document.exitFullscreen||document.webkitExitFullscreen||function(){}).call(document);}});
document.addEventListener('fullscreenchange',()=>{btnFs.classList.toggle('activo',!!document.fullscreenElement);btnFs.textContent=document.fullscreenElement?'✕':'⛶';setTimeout(()=>map.invalidateSize(),200);});

// Zoom cuya barra de escala marca los metros pedidos (depende de la latitud)
function zoomParaEscala(metros){
  const lat=(miPos||map.getCenter()).lat;
  const pasos=[10,20,50,100,200,500,1000,2000,5000,10000,20000,50000,100000];
  for(let z=19;z>=3;z--){
    const mPerPx=40075016.686*Math.abs(Math.cos(lat*Math.PI/180))/Math.pow(2,z+8);
    const obj=mPerPx*90;let v=pasos[0];
    for(const s of pasos)if(s<=obj)v=s;
    if(v===metros)return z;
  }
  return 14;
}
function actualizarEscala(){const c=map.getCenter(),p=map.getZoom();const mPerPx=40075016.686*Math.abs(Math.cos(c.lat*Math.PI/180))/Math.pow(2,p+8);const objetivo=mPerPx*90;const pasos=[10,20,50,100,200,500,1000,2000,5000,10000,20000,50000,100000];let v=pasos[0];for(const s of pasos){if(s<=objetivo)v=s;}document.getElementById('escala-box').textContent=v>=1000?(v/1000)+' km':v+' m';}
map.on('zoomend moveend',actualizarEscala);actualizarEscala();

/* Alto útil de las columnas de botones: hasta donde empiece el panel del perfil.
   Se calcula en vivo porque el perfil cambia de alto al plegarlo y al girar el
   móvil; así en pantallas cortas los botones se desplazan pero siguen usables. */
function ajustarColumnas(){
  const izq=document.getElementById('ctrl-tl'),der=document.getElementById('ctrl-nav');
  const pf=document.getElementById('perfil');
  if(!izq||!der||!pf)return;
  const tope=pf.getBoundingClientRect().top;
  for(const c of [izq,der]){
    const arriba=c.getBoundingClientRect().top;
    const libre=Math.max(96,tope-arriba-10);      // nunca por debajo de dos botones
    c.style.maxHeight=Math.round(libre)+'px';
  }
}
window.addEventListener('resize',ajustarColumnas);
window.addEventListener('orientationchange',()=>setTimeout(ajustarColumnas,250));

/* Mini perfil de la columna derecha: ventana de ±2 km alrededor de tu posición,
   con las mismas barras de pendiente que la gráfica grande. */
function dibujarMiniPerfil(){
  const wrap=document.getElementById('mini-wrap'),cv=document.getElementById('mini-perfil');
  if(!wrap||!cv)return;
  const posD=rutomPosD();
  const hud=document.getElementById('hud');
  // con itinerario en pantalla la columna es suya entera: aquí no se dibuja nada
  if(!perfil||posD==null||(hud&&hud.classList.contains('con-rutom'))){wrap.style.display='none';return;}
  wrap.style.display='block';
  const W=wrap.clientWidth,H=62;if(W<20)return;
  const dpr=window.devicePixelRatio||1;
  cv.width=W*dpr;cv.height=H*dpr;
  const ctx=cv.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  const VENT=2000;                                   // ±2 km a la vista
  const d0=Math.max(0,posD-VENT),d1=Math.min(perfil.total,posD+VENT);
  const span=Math.max(1,d1-d0);
  const X=d=>((d-d0)/span)*W;
  // rango de cotas de la ventana, no de toda la ruta
  let mn=Infinity,mx=-Infinity;
  for(let k=0;k<=60;k++){const e=elevAtD(d0+span*k/60);mn=Math.min(mn,e);mx=Math.max(mx,e);}
  const rango=Math.max(12,mx-mn),base=H-9;
  const Y=e=>4+(1-(e-mn)/rango)*(base-4);
  for(let px=0;px<=W;px++){
    const d=d0+(px/W)*span;
    ctx.strokeStyle=colorSlope(slopeAtD(d));
    ctx.beginPath();ctx.moveTo(px+0.5,base);ctx.lineTo(px+0.5,Y(elevAtD(d)));ctx.stroke();
  }
  ctx.strokeStyle='#1a1a1a';ctx.lineWidth=1.2;ctx.beginPath();
  for(let px=0,st=false;px<=W;px+=2){const y=Y(elevAtD(d0+(px/W)*span));if(!st){ctx.moveTo(px,y);st=true;}else ctx.lineTo(px,y);}
  ctx.stroke();
  // marcas de los puntos del itinerario dentro de la ventana
  for(const p of ITIN){
    const d=p.kmT*1000;if(d<d0||d>d1)continue;
    const x=X(d);ctx.strokeStyle='rgba(31,74,43,.55)';ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(x,base);ctx.lineTo(x,Y(elevAtD(d)));ctx.stroke();
    ctx.fillStyle='#1f4a2b';ctx.beginPath();ctx.arc(x,Y(elevAtD(d)),2.4,0,7);ctx.fill();
  }
  // tu posición
  const xp=X(posD),yp=Y(elevAtD(posD));
  ctx.strokeStyle='#e2001a';ctx.lineWidth=1.6;
  ctx.beginPath();ctx.moveTo(xp,4);ctx.lineTo(xp,base);ctx.stroke();
  ctx.fillStyle='#e2001a';ctx.beginPath();ctx.arc(xp,yp,4,0,7);ctx.fill();
  ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();
  // eje inferior y cotas
  ctx.strokeStyle='#c9cfca';ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(0,base+.5);ctx.lineTo(W,base+.5);ctx.stroke();
  ctx.font='8.5px Montserrat,system-ui';ctx.fillStyle='#6a756f';
  ctx.textAlign='left';ctx.textBaseline='bottom';ctx.fillText((d0/1000).toFixed(1)+' km',2,H-1);
  ctx.textAlign='right';ctx.fillText((d1/1000).toFixed(1)+' km',W-2,H-1);
  document.getElementById('mini-tag').textContent=
    Math.round(elevAtD(posD))+' m · '+(slopeAtD(posD)>=0?'+':'')+slopeAtD(posD).toFixed(1)+'%';
}
window.addEventListener('resize',()=>{if(perfil)dibujarMiniPerfil();});

let estTimer=null;
function guardarEstado(){clearTimeout(estTimer);estTimer=setTimeout(()=>{const c=map.getCenter();idbPut('meta',{base:baseNom,center:[c.lat,c.lng],zoom:map.getZoom()},'estado').catch(()=>{});},600);}
map.on('moveend',guardarEstado);

const panel=document.getElementById('panel-control');
function abrirPanel(){panel.classList.add('abierto');}function cerrarPanel(){panel.classList.remove('abierto');}
document.getElementById('btn-menu').addEventListener('click',abrirPanel);
document.getElementById('cerrar-panel').addEventListener('click',cerrarPanel);
document.querySelector('#hud .marca').addEventListener('click',e=>{if(e.target.closest('#hud-ocultar'))return;document.getElementById('hud').classList.toggle('plegado');setTimeout(()=>map.invalidateSize(),260);});
/* Ocultar / mostrar el panel derecho. El mapa cambia de tamaño, así que hay que
   avisar a Leaflet cuando acaba la transición (250 ms). */
function hudOculto(v){
  document.getElementById('app').classList.toggle('hud-oculto',v);
  setTimeout(()=>{map.invalidateSize();if(perfil)dibujarPerfilChart();},280);
}
document.getElementById('hud-ocultar').addEventListener('click',e=>{e.stopPropagation();hudOculto(true);});
document.getElementById('hud-mostrar').addEventListener('click',()=>hudOculto(false));
/* ===================== MAPAS OFFLINE .mbtiles =====================
   Un .mbtiles es una base SQLite con las teselas dentro. Se lee a trozos con
   file.slice(), sin cargar el fichero en memoria, para que sirva con archivos de
   varios GB. Implementa lo justo del formato SQLite: cabecera, recorrido de los
   árboles B y cadenas de desbordamiento (las teselas casi siempre desbordan). */
function sqlVarint(u8,o){
  let v=0;
  for(let i=0;i<8;i++){const b=u8[o+i];v=v*128+(b&0x7f);if(!(b&0x80))return [v,i+1];}
  return [v*256+u8[o+8],9];
}
function sqlRegistro(buf){
  const [hdr,n0]=sqlVarint(buf,0);
  let o=n0;const tipos=[];
  while(o<hdr){const [t,n]=sqlVarint(buf,o);tipos.push(t);o+=n;}
  let p=hdr;const vals=[];
  const LARGO=[0,1,2,3,4,6,8];
  for(const t of tipos){
    if(t===0)vals.push(null);
    else if(t>=1&&t<=6){const l=LARGO[t];let v=0;for(let i=0;i<l;i++)v=v*256+buf[p+i];
      if(buf[p]&0x80)v-=Math.pow(256,l);vals.push(v);p+=l;}
    else if(t===7){vals.push(new DataView(buf.buffer,buf.byteOffset+p,8).getFloat64(0));p+=8;}
    else if(t===8)vals.push(0);
    else if(t===9)vals.push(1);
    else if(t>=12&&t%2===0){const l=(t-12)/2;vals.push(buf.subarray(p,p+l));p+=l;}
    else{const l=(t-13)/2;vals.push(new TextDecoder().decode(buf.subarray(p,p+l)));p+=l;}
  }
  return vals;
}
async function mbtAbrir(file){
  const cab=new Uint8Array(await file.slice(0,100).arrayBuffer());
  if(new TextDecoder().decode(cab.subarray(0,15))!=='SQLite format 3')
    throw new Error('no parece un .mbtiles (no es una base SQLite)');
  const dvc=new DataView(cab.buffer);
  let ps=dvc.getUint16(16);if(ps===1)ps=65536;
  const usable=ps-cab[20];
  const cache=new Map();
  async function pag(n){
    if(cache.has(n))return cache.get(n);
    const b=new Uint8Array(await file.slice((n-1)*ps,n*ps).arrayBuffer());
    if(cache.size>80)cache.clear();
    cache.set(n,b);return b;
  }
  const maxTabla=usable-35, maxIdx=Math.floor((usable-12)*64/255)-23,
        minLocal=Math.floor((usable-12)*32/255)-23;
  async function carga(pg,off,size,esTabla){
    const max=esTabla?maxTabla:maxIdx;
    let local=size;
    if(size>max){local=minLocal+((size-minLocal)%(usable-4));if(local>max)local=minLocal;}
    const out=new Uint8Array(size);
    out.set(pg.subarray(off,off+local),0);
    let hecho=local;
    if(size>local){
      let sig=new DataView(pg.buffer,pg.byteOffset,pg.byteLength).getUint32(off+local);
      while(sig&&hecho<size){
        const op=await pag(sig);
        sig=new DataView(op.buffer,op.byteOffset,op.byteLength).getUint32(0);
        const t=Math.min(usable-4,size-hecho);
        out.set(op.subarray(4,4+t),hecho);hecho+=t;
      }
    }
    return out;
  }
  const dvDe=p=>new DataView(p.buffer,p.byteOffset,p.byteLength);
  // recorre el catálogo (sqlite_master) para localizar tabla e índice
  async function catalogo(){
    const out=[];
    async function anda(n){
      const pg=await pag(n),base=(n===1)?100:0,tipo=pg[base],dv=dvDe(pg);
      const nc=dv.getUint16(base+3);
      if(tipo===0x0D){
        for(let i=0;i<nc;i++){
          let o=dv.getUint16(base+8+i*2);
          const [sz,a]=sqlVarint(pg,o);o+=a;const [,b]=sqlVarint(pg,o);o+=b;
          out.push(sqlRegistro(await carga(pg,o,sz,true)));
        }
      }else if(tipo===0x05){
        for(let i=0;i<nc;i++)await anda(dv.getUint32(dv.getUint16(base+12+i*2)));
        await anda(dv.getUint32(base+8));
      }
    }
    await anda(1);return out;
  }
  const cat=await catalogo();
  const tabla=cat.find(r=>r[0]==='table'&&r[1]==='tiles');
  if(!tabla){
    const vista=cat.find(r=>r[0]==='view'&&r[1]==='tiles');
    throw new Error(vista
      ? 'este archivo usa el esquema con vistas (map/images), aún no soportado'
      : 'la base no tiene tabla "tiles"');
  }
  /* Dos esquemas conviven en la práctica:
       MBTiles        -> tiles(zoom_level, tile_column, tile_row, tile_data), fila en TMS
       OruxMaps/RMaps -> tiles(x, y, z, s, image) con clave primaria compuesta, fila en XYZ
     Se deducen las columnas del CREATE TABLE en vez de darlas por supuestas. */
  const sqlTabla=tabla[4]||'';
  const cuerpo=sqlTabla.slice(sqlTabla.indexOf('(')+1,sqlTabla.lastIndexOf(')'));
  const columnas=[],pkCols=[];
  let prof=0,acc='';
  const trozos=[];
  for(const ch of cuerpo){
    if(ch==='(')prof++; if(ch===')')prof--;
    if(ch===','&&prof===0){trozos.push(acc);acc='';}else acc+=ch;
  }
  if(acc.trim())trozos.push(acc);
  for(const t of trozos){
    const s=t.trim();
    const mpk=/^primary\s+key\s*\(([^)]*)\)/i.exec(s);
    if(mpk){mpk[1].split(',').forEach(c=>pkCols.push(c.trim().replace(/["'`\[\]]/g,'')));continue;}
    if(/^(unique|check|foreign|constraint)\b/i.test(s))continue;
    const nom=s.split(/\s+/)[0].replace(/["'`\[\]]/g,'');
    if(nom)columnas.push(nom);
    if(/\bprimary\s+key\b/i.test(s)&&!mpk)pkCols.push(nom);
  }
  const buscaCol=(...alias)=>columnas.findIndex(c=>alias.includes(c.toLowerCase()));
  const iZ=buscaCol('zoom_level','z','zoom'),
        iX=buscaCol('tile_column','x'),
        iY=buscaCol('tile_row','y'),
        iBlob=buscaCol('tile_data','image','tile','png');
  if(iZ<0||iX<0||iY<0||iBlob<0)
    throw new Error('no reconozco las columnas de la tabla "tiles" ('+columnas.join(', ')+')');
  const esMBTiles=columnas.some(c=>c.toLowerCase()==='zoom_level');
  // índice: explícito si lo hay; si no, el implícito de la clave primaria
  let rootIdx=null,idxCols=null;
  const idxExpl=cat.find(r=>r[0]==='index'&&r[2]==='tiles'&&r[4]&&/\(/.test(r[4]));
  if(idxExpl){
    rootIdx=idxExpl[3];
    idxCols=idxExpl[4].slice(idxExpl[4].lastIndexOf('(')+1,idxExpl[4].lastIndexOf(')'))
      .split(',').map(c=>c.trim().replace(/["'`\[\]]/g,''));
  }else{
    const auto=cat.find(r=>r[0]==='index'&&r[2]==='tiles'&&!r[4]);
    if(auto&&pkCols.length){rootIdx=auto[3];idxCols=pkCols.slice();}
  }
  if(rootIdx==null)
    throw new Error('la tabla "tiles" no tiene índice ni clave primaria: no se puede buscar sin leer el archivo entero');
  const rootTabla=tabla[3];
  const meta={};
  const mt=cat.find(r=>r[0]==='table'&&r[1]==='metadata');
  // posición de z, x, y dentro de la clave del índice
  const posEn=nom=>idxCols.findIndex(c=>c.toLowerCase()===nom.toLowerCase());
  const pZ=posEn(columnas[iZ]),pX=posEn(columnas[iX]),pY=posEn(columnas[iY]);
  if(pZ<0||pX<0||pY<0)
    throw new Error('el índice no cubre zoom, columna y fila ('+idxCols.join(', ')+')');
  // longitud del prefijo que podemos comparar: hasta la última de las tres
  const prefijo=Math.max(pZ,pX,pY)+1;
  // búsqueda del rowid en el índice, respetando el orden real de sus columnas
  async function buscaIdx(clave){
    const cmp=v=>{for(let i=0;i<prefijo;i++){
      if(clave[i]==null)continue;                 // columna intermedia desconocida (p. ej. "s")
      if(v[i]<clave[i])return -1;if(v[i]>clave[i])return 1;}return 0;};
    async function anda(n){
      const pg=await pag(n),base=(n===1)?100:0,tipo=pg[base],dv=dvDe(pg);
      const hoja=(tipo===0x0A),nc=dv.getUint16(base+3),arr=base+(hoja?8:12);
      let lo=0,hi=nc-1,idxCel=nc;
      while(lo<=hi){
        const mid=(lo+hi)>>1;let o=dv.getUint16(arr+mid*2);
        if(!hoja)o+=4;
        const [sz,a]=sqlVarint(pg,o);o+=a;
        const v=sqlRegistro(await carga(pg,o,sz,false));
        const c=cmp(v);
        if(c===0)return v[idxCols.length];   // el rowid va tras todas las columnas del índice
        if(c>0){idxCel=mid;hi=mid-1;}else lo=mid+1;
      }
      if(hoja)return null;
      const hijo=idxCel<nc?dv.getUint32(dv.getUint16(arr+idxCel*2)):dv.getUint32(base+8);
      return anda(hijo);
    }
    return anda(rootIdx);
  }
  // búsqueda del registro por rowid en la tabla
  async function buscaTabla(rowid){
    let n=rootTabla;
    for(;;){
      const pg=await pag(n),base=(n===1)?100:0,tipo=pg[base],dv=dvDe(pg);
      const nc=dv.getUint16(base+3);
      if(tipo===0x0D){
        let lo=0,hi=nc-1;
        while(lo<=hi){
          const mid=(lo+hi)>>1;let o=dv.getUint16(base+8+mid*2);
          const [sz,a]=sqlVarint(pg,o);o+=a;const [rid,b]=sqlVarint(pg,o);o+=b;
          if(rid===rowid)return sqlRegistro(await carga(pg,o,sz,true));
          if(rid<rowid)lo=mid+1;else hi=mid-1;
        }
        return null;
      }else if(tipo===0x05){
        let lo=0,hi=nc-1,idxCel=nc;
        while(lo<=hi){
          const mid=(lo+hi)>>1,off=dv.getUint16(base+12+mid*2);
          if(sqlVarint(pg,off+4)[0]>=rowid){idxCel=mid;hi=mid-1;}else lo=mid+1;
        }
        n=idxCel<nc?dv.getUint32(dv.getUint16(base+12+idxCel*2)):dv.getUint32(base+8);
      }else return null;
    }
  }
  if(mt){
    async function anda(n){
      const pg=await pag(n),base=(n===1)?100:0,tipo=pg[base],dv=dvDe(pg);
      const nc=dv.getUint16(base+3);
      if(tipo===0x0D){for(let i=0;i<nc;i++){
        let o=dv.getUint16(base+8+i*2);const [sz,a]=sqlVarint(pg,o);o+=a;const [,b]=sqlVarint(pg,o);o+=b;
        const r=sqlRegistro(await carga(pg,o,sz,true));if(r[0])meta[r[0]]=r[1];}}
      else if(tipo===0x05){for(let i=0;i<nc;i++)await anda(dv.getUint32(dv.getUint16(base+12+i*2)));await anda(dv.getUint32(base+8));}
    }
    await anda(mt[3]);
  }
  /* Muestrea unos registros para deducir dos convenciones que no vienen escritas:
     si el zoom se guarda tal cual o como 17-zoom (RMaps), y qué zooms existen. */
  const muestra=[];
  await (async function anda(n,tope){
    if(muestra.length>=tope)return;
    const pg=await pag(n),base=(n===1)?100:0,tipo=pg[base],dv=dvDe(pg);
    const nc=dv.getUint16(base+3);
    if(tipo===0x0D){
      for(let i=0;i<nc&&muestra.length<tope;i++){
        let o=dv.getUint16(base+8+i*2);
        const [sz,a]=sqlVarint(pg,o);o+=a;const [,b]=sqlVarint(pg,o);o+=b;
        const r=sqlRegistro(await carga(pg,o,sz,true));
        muestra.push([r[iZ],r[iX],r[iY]]);
      }
    }else if(tipo===0x05){
      for(let i=0;i<nc&&muestra.length<tope;i++)await anda(dv.getUint32(dv.getUint16(base+12+i*2)),tope);
      if(muestra.length<tope)await anda(dv.getUint32(base+8),tope);
    }
  })(rootTabla,300);
  // si algún x no cabe en 2^z, ese z no es el zoom real: es la convención 17-z
  let invertido=false;
  for(const [z,x,y] of muestra){
    if(z==null)continue;
    if(x>=Math.pow(2,z)||y>=Math.pow(2,z)){invertido=true;break;}
  }
  const zGuardado=z=>invertido?(17-z):z;
  const zooms=muestra.filter(m=>m[0]!=null).map(m=>invertido?17-m[0]:m[0]);
  const zmin=zooms.length?Math.min(...zooms):0, zmax=zooms.length?Math.max(...zooms):19;
  return {
    meta, pageSize:ps, esMBTiles, invertido, columnas,
    zoomMin:+(meta.minzoom!=null?meta.minzoom:zmin),
    zoomMax:+(meta.maxzoom!=null?meta.maxzoom:zmax),
    // recibe siempre coordenadas XYZ; aquí se traduce al criterio del archivo
    async tesela(z,x,yXYZ){
      const fila=esMBTiles?(Math.pow(2,z)-1-yXYZ):yXYZ;   // MBTiles guarda la fila en TMS
      const clave=[];
      clave[pZ]=zGuardado(z);clave[pX]=x;clave[pY]=fila;
      const rid=await buscaIdx(clave);
      if(rid==null)return null;
      const r=await buscaTabla(rid);
      return (r&&r[iBlob]&&r[iBlob].length)?r[iBlob]:null;
    }
  };
}

// Capa de Leaflet servida desde la base local (sin red). Se pasan coordenadas
// XYZ tal cual; el lector ya sabe qué convención usa cada archivo.
const TileMBT=L.TileLayer.extend({
  createTile:function(coords,done){
    const img=document.createElement('img');img.alt='';
    const mbt=this.options.mbt,tipo=this.options.tipoImg||'image/png';
    mbt.tesela(coords.z,coords.x,coords.y).then(b=>{
      if(!b){done(null,img);return;}
      img.src=URL.createObjectURL(new Blob([b],{type:tipo}));
      img.onload=()=>done(null,img);
      img.onerror=()=>done(null,img);
    }).catch(()=>done(null,img));
    return img;
  },
  getTileUrl:function(){return '';}
});

async function importarMBTiles(file){
  aviso('Abriendo mapa offline…',3000);
  const mbt=await mbtAbrir(file);
  const nombre=(mbt.meta.name||file.name.replace(/\.(mbtiles|sqlitedb|sqlite|db)$/i,''));
  const fmt=(mbt.meta.format||'png').toLowerCase();
  const capa=new TileMBT('',{mbt,tipoImg:fmt==='jpg'||fmt==='jpeg'?'image/jpeg':'image/'+fmt,
    minZoom:0,maxZoom:19,
    minNativeZoom:mbt.zoomMin,maxNativeZoom:mbt.zoomMax,
    attribution:(mbt.meta.attribution||'Mapa offline')});
  const nom=nombre+' (offline)';
  BASES.push({nom,capa});
  const r=document.createElement('label');r.className='base-opt';
  r.innerHTML=`<input type="radio" name="base"><span>${nom}</span>`;r.dataset.nom=nom;
  r.querySelector('input').addEventListener('change',()=>switchBase(BASES.find(b=>b.nom===nom)));
  listaBases.appendChild(r);
  seleccionarBase(nom);
  // encuadra si el archivo declara sus límites
  if(mbt.meta.bounds){
    const b=mbt.meta.bounds.split(',').map(Number);
    if(b.length===4&&b.every(isFinite))map.fitBounds([[b[1],b[0]],[b[3],b[2]]]);
  }
  aviso(`Mapa offline "${nombre}" listo · zoom ${mbt.meta.minzoom||'?'}–${mbt.meta.maxzoom||'?'}`,6000);
  return mbt;
}

/* ===================== MAPAS OFFLINE .osm.map (Mapsforge) =====================
   Un .map de Mapsforge no trae imágenes: trae el mapa en vectores (carreteras,
   ríos, bosques, edificios) muy comprimido. Son los archivos de OpenAndroMaps y
   los de download.mapsforge.org. Aquí se leen y se pintan a mano en un <canvas>,
   una tesela cada vez, así que no hace falta ni red ni librería externa.

   El archivo se recorre a trozos con file.slice(), igual que el .mbtiles, para
   que funcione con mapas de un país entero sin cargarlos en memoria.

   Estructura del formato (versiones 3 a 5):
     cabecera → lista de etiquetas → n intervalos de zoom
     cada intervalo → índice de teselas (5 bytes por tesela) + bloques
     cada bloque → tabla de zoom, POIs y ways con coordenadas en deltas
   Los números van en «variable byte encoding»: 7 bits útiles por byte. */

const MF_TD=new TextDecoder();

/* Cachés con hueco fijo: al llenarse sueltan lo más antiguo, no todo. Vaciarlas
   enteras obligaría a releer y reinterpretar bloques que se acaban de usar, que
   es justo lo que pasa al arrastrar el mapa de un lado a otro. */
function mfMeter(cache,tope){
  while(cache.size>=tope){const k=cache.keys().next().value;cache.delete(k);}
}

// Lector por trozos con caché: pide bytes sueltos sin releer el archivo entero.
function mfLector(file){
  const TROZO=1<<16, cache=new Map();
  async function trozo(n){
    if(cache.has(n))return cache.get(n);
    const b=new Uint8Array(await file.slice(n*TROZO,Math.min((n+1)*TROZO,file.size)).arrayBuffer());
    mfMeter(cache,96);
    cache.set(n,b);return b;
  }
  return async function leer(pos,len){
    if(len<=0)return new Uint8Array(0);
    const out=new Uint8Array(len);
    let hecho=0;
    while(hecho<len){
      const n=Math.floor((pos+hecho)/TROZO), off=(pos+hecho)-n*TROZO;
      const b=await trozo(n);
      const t=Math.min(b.length-off,len-hecho);
      if(t<=0)break;
      out.set(b.subarray(off,off+t),hecho);hecho+=t;
    }
    return out;
  };
}

// Cursor sobre un Uint8Array con los tipos que usa el formato.
function mfCursor(buf){
  const dv=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);
  const c={p:0,buf};
  c.u8=()=>buf[c.p++];
  c.u16=()=>{const v=dv.getUint16(c.p);c.p+=2;return v;};
  c.i32=()=>{const v=dv.getInt32(c.p);c.p+=4;return v;};
  c.i64=()=>{const v=Number(dv.getBigInt64(c.p));c.p+=8;return v;};
  c.i8=()=>{const v=dv.getInt8(c.p);c.p+=1;return v;};
  c.i16=()=>{const v=dv.getInt16(c.p);c.p+=2;return v;};
  c.f32=()=>{const v=dv.getFloat32(c.p);c.p+=4;return v;};
  // entero sin signo: 7 bits por byte, el de menos peso primero
  c.vbeU=()=>{let v=0,s=1,b;do{b=buf[c.p++];v+=(b&0x7f)*s;s*=128;}while(b&0x80);return v;};
  // con signo: el último byte guarda 6 bits y el signo en 0x40
  c.vbeS=()=>{let v=0,s=1,b;for(;;){b=buf[c.p++];
    if(b&0x80){v+=(b&0x7f)*s;s*=128;}else{v+=(b&0x3f)*s;return (b&0x40)?-v:v;}}};
  c.str=()=>{const n=c.vbeU();const s=MF_TD.decode(buf.subarray(c.p,c.p+n));c.p+=n;return s;};
  c.saltar=n=>{c.p+=n;};
  return c;
}

/* Los nombres traducidos vienen apretados en una sola cadena:
   «Andorra la Vella \r es \b Andorra la Vieja \r fr \b Andorre-la-Vieille».
   Se queda con el castellano si está y, si no, con el nombre del sitio. */
function mfNombre(s){
  if(!s||s.indexOf('\r')<0)return s;
  const p=s.split('\r');
  for(let i=1;i<p.length;i++){
    const j=p[i].indexOf('\b');
    if(j>0&&p[i].slice(0,j).toLowerCase()==='es')return p[i].slice(j+1);
  }
  return p[0];
}

/* Etiquetas con valor variable. Unas cuantas —«ele=%f», «building:levels=%b»—
   no guardan el valor en la tabla de la cabecera sino en cada elemento, justo
   detrás de los números de etiqueta. Aquí no se usan esos valores, pero hay que
   leerlos igual: si no, se pierde el sitio y a partir de ahí todo sale torcido
   (un POI corrido arrastra a todos los siguientes del bloque). Se apunta de qué
   tipo es cada una al abrir el archivo. */
function mfTabla(lista){
  return lista.map(t=>{
    const i=t.indexOf('='), val=i<0?'':t.slice(i+1);
    return {t,v:(val.length===2&&val[0]==='%')?val[1]:0};
  });
}
// lee y tira el valor: 1 byte, 2, 4 o una cadena, según el tipo
function mfValor(c,v){
  if(v==='b')c.i8();
  else if(v==='h')c.i16();
  else if(v==='i')c.i32();
  else if(v==='f')c.f32();
  else if(v==='s')c.str();
}
/* Los números de etiqueta van todos seguidos y sus valores después, en el mismo
   orden: no se pueden leer entrelazados. */
function mfTags(c,tabla,n,fuera){
  const ids=[],tags=[];
  for(let i=0;i<n;i++){
    const id=c.vbeU();
    ids.push(id);
    if(tabla[id])tags.push(tabla[id].t);
    else fuera.mal=true;
  }
  for(const id of ids){const e=tabla[id];if(e&&e.v)mfValor(c,e.v);}
  return tags;
}

const mfTileX=(lon,z)=>Math.floor((lon+180)/360*Math.pow(2,z));
const mfTileY=(lat,z)=>{const r=lat*Math.PI/180;
  return Math.floor((1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*Math.pow(2,z));};
const mfXaLon=(x,z)=>x/Math.pow(2,z)*360-180;
const mfYaLat=(y,z)=>{const n=Math.PI-2*Math.PI*y/Math.pow(2,z);
  return 180/Math.PI*Math.atan(0.5*(Math.exp(n)-Math.exp(-n)));};

async function mfAbrir(file){
  const leer=mfLector(file);
  const firma=await leer(0,24);
  if(MF_TD.decode(firma.subarray(0,20))!=='mapsforge binary OSM')
    throw new Error('no parece un mapa Mapsforge (.map)');
  const tamCab=new DataView(firma.buffer,firma.byteOffset,firma.byteLength).getInt32(20);
  if(!(tamCab>0&&tamCab<1<<22))throw new Error('cabecera del .map ilegible');
  const c=mfCursor(await leer(24,tamCab));
  const version=c.i32();
  if(version<3||version>5)throw new Error('versión '+version+' del formato .map, no soportada');
  c.i64();                                   // tamaño declarado del archivo
  c.i64();                                   // fecha de creación
  const minLat=c.i32()/1e6,minLon=c.i32()/1e6,maxLat=c.i32()/1e6,maxLon=c.i32()/1e6;
  const tileSize=c.u16()||256;
  const proy=c.str();
  if(proy&&!/mercator/i.test(proy))throw new Error('proyección "'+proy+'" no soportada');
  const flags=c.u8();
  const debug=!!(flags&0x80);
  if(flags&0x40){c.i32();c.i32();}           // posición inicial sugerida
  if(flags&0x20)c.u8();                      // zoom inicial sugerido
  if(flags&0x10)c.str();                     // idiomas preferidos
  const comentario=(flags&0x08)?c.str():'';
  const creadoPor=(flags&0x04)?c.str():'';
  const lPoi=[],lWay=[];
  let n=c.u16();for(let i=0;i<n;i++)lPoi.push(c.str());
  n=c.u16();for(let i=0;i<n;i++)lWay.push(c.str());
  const tagsPoi=mfTabla(lPoi), tagsWay=mfTabla(lWay);
  const nInt=c.u8();
  const intervalos=[];
  for(let i=0;i<nInt;i++){
    const iv={base:c.u8(),zMin:c.u8(),zMax:c.u8(),inicio:c.i64(),tam:c.i64()};
    // rejilla de bloques: las teselas del zoom base que caben en el recuadro del mapa
    iv.xMin=mfTileX(minLon,iv.base);iv.xMax=mfTileX(maxLon,iv.base);
    iv.yMin=mfTileY(maxLat,iv.base);iv.yMax=mfTileY(minLat,iv.base);
    iv.ancho=iv.xMax-iv.xMin+1;iv.alto=iv.yMax-iv.yMin+1;
    iv.bloques=iv.ancho*iv.alto;
    iv.idx=iv.inicio+(debug?16:0);           // el índice va tras su firma de depuración
    intervalos.push(iv);
  }
  if(!intervalos.length)throw new Error('el .map no declara ningún intervalo de zoom');

  const idxCache=new Map();                  // páginas del índice ya leídas
  async function entradaIdx(iv,k){
    // se leen de 128 en 128 entradas: los bloques vecinos se piden casi siempre juntos
    const pag=Math.floor(k/128), clave=iv.inicio+':'+pag;
    let b=idxCache.get(clave);
    if(!b){
      const desde=pag*128, cuantas=Math.min(128,iv.bloques-desde);
      b=await leer(iv.idx+desde*5,cuantas*5);
      mfMeter(idxCache,64);
      idxCache.set(clave,b);
    }
    const o=(k-pag*128)*5;
    if(o+5>b.length)return null;
    let v=0;for(let i=0;i<5;i++)v=v*256+b[o+i];
    return {agua:v>=0x8000000000, off:v%0x8000000000};
  }

  const bloqueCache=new Map();               // bloques ya interpretados
  async function bloque(iv,bx,by){
    if(bx<iv.xMin||bx>iv.xMax||by<iv.yMin||by>iv.yMax)return null;
    const k=(by-iv.yMin)*iv.ancho+(bx-iv.xMin);
    const clave=iv.inicio+'/'+k;
    if(bloqueCache.has(clave))return bloqueCache.get(clave);
    const e=await entradaIdx(iv,k);
    if(!e)return null;
    let fin=iv.tam;
    if(k+1<iv.bloques){const e2=await entradaIdx(iv,k+1);if(e2&&e2.off>e.off)fin=e2.off;}
    const tam=fin-e.off;
    let dat={agua:e.agua,pois:[],ways:[],cum:[],zMin:iv.zMin};
    if(tam>0&&tam<1<<26){
      try{
        dat=mfBloque(await leer(iv.inicio+e.off,tam),iv,debug,tagsPoi,tagsWay,
                     mfYaLat(by,iv.base),mfXaLon(bx,iv.base));
        dat.agua=e.agua;
      }catch(err){dat={agua:e.agua,pois:[],ways:[],cum:[],zMin:iv.zMin};}
    }
    mfMeter(bloqueCache,160);
    bloqueCache.set(clave,dat);
    return dat;
  }

  return {
    intervalos,debug,tileSize,comentario,creadoPor,
    bounds:[[minLat,minLon],[maxLat,maxLon]],
    zoomMin:Math.min(...intervalos.map(i=>i.zMin)),
    zoomMax:Math.max(...intervalos.map(i=>i.zMax)),
    // intervalo que cubre este zoom; si ninguno llega, el más cercano
    intervaloDe(z){
      for(const iv of intervalos)if(z>=iv.zMin&&z<=iv.zMax)return iv;
      let mejor=intervalos[0],dist=Infinity;
      for(const iv of intervalos){
        const d=z<iv.zMin?iv.zMin-z:z-iv.zMax;
        if(d<dist){dist=d;mejor=iv;}
      }
      return mejor;
    },
    bloque
  };
}

// Interpreta un bloque: tabla de zoom, POIs y ways. Se leen enteros y luego se
// recorta por zoom al pintar, que las cuentas de la tabla son acumuladas.
function mfBloque(buf,iv,debug,tagsPoi,tagsWay,latTesela,lonTesela){
  const c=mfCursor(buf);
  if(debug)c.saltar(32);
  // la tabla guarda cuántos entran nuevos en cada zoom: se van sumando
  const nz=iv.zMax-iv.zMin+1, cum=[];
  let sp=0,sw=0;
  for(let i=0;i<nz;i++){sp+=c.vbeU();sw+=c.vbeU();cum.push([sp,sw]);}
  const inicioWays=c.vbeU()+c.p;             // relativo al byte siguiente a este campo
  const aviso2={mal:false};                  // se levanta si aparece una etiqueta rara
  const totPoi=cum.length?cum[nz-1][0]:0, totWay=cum.length?cum[nz-1][1]:0;
  const pois=[],ways=[];
  for(let i=0;i<totPoi&&c.p<inicioWays;i++){
    if(debug)c.saltar(32);
    const lat=latTesela+c.vbeS()/1e6, lon=lonTesela+c.vbeS()/1e6;
    const esp=c.u8(), nTags=esp&0x0f;
    const tags=mfTags(c,tagsPoi,nTags,aviso2);
    if(aviso2.mal)break;            // etiqueta desconocida: el resto ya no es fiable
    const f=c.u8();
    const nombre=(f&0x80)?mfNombre(c.str()):'';
    if(f&0x40)c.str();                       // número de portal
    const ele=(f&0x20)?c.vbeS():null;
    pois.push({lat,lon,tags,nombre,ele});
  }
  c.p=inicioWays;
  for(let i=0;i<totWay&&c.p<buf.length;i++){
    if(debug)c.saltar(32);
    const tam=c.vbeU(), fin=c.p+tam;
    c.u16();                                 // máscara de sub-teselas: aquí no hace falta
    const esp=c.u8(), nTags=esp&0x0f;
    const capa=((esp&0xf0)>>4)-5;
    const tags=mfTags(c,tagsWay,nTags,aviso2);
    if(aviso2.mal){aviso2.mal=false;c.p=fin;continue;}   // el tamaño salva este way
    const f=c.u8();
    const nombre=(f&0x80)?mfNombre(c.str()):'';
    if(f&0x40)c.str();                       // número de portal
    if(f&0x20)c.str();                       // referencia (p. ej. «N-630»)
    if(f&0x10){c.vbeS();c.vbeS();}           // posición de la etiqueta
    const nBloques=(f&0x08)?c.vbeU():1;
    const doble=!!(f&0x04);
    /* Un way puede traer varios «bloques de datos», y cada uno su contorno más
       los anillos interiores que le abren huecos. Se guardan agrupados: al
       rellenar hay que tratar cada grupo por separado, o los huecos de uno
       borrarían el relleno de otro. */
    const grupos=[];
    // recuadro del way: al pintar sirve para descartarlo sin recorrer sus puntos
    let bS=90,bO=180,bN=-90,bE=-180;
    for(let b=0;b<nBloques;b++){
      const nCoord=c.vbeU();
      const g=[];
      for(let k=0;k<nCoord;k++){
        const np=c.vbeU();
        if(np<1||np>200000){b=nBloques;break;}   // dato absurdo: se deja este way
        const pts=new Float64Array(np*2);
        let lat=latTesela+c.vbeS()/1e6, lon=lonTesela+c.vbeS()/1e6;
        pts[0]=lat;pts[1]=lon;
        if(lat<bS)bS=lat;if(lat>bN)bN=lat;if(lon<bO)bO=lon;if(lon>bE)bE=lon;
        let dLat=0,dLon=0;
        for(let j=1;j<np;j++){
          if(doble){dLat+=c.vbeS();dLon+=c.vbeS();lat+=dLat/1e6;lon+=dLon/1e6;}
          else{lat+=c.vbeS()/1e6;lon+=c.vbeS()/1e6;}
          pts[j*2]=lat;pts[j*2+1]=lon;
          if(lat<bS)bS=lat;if(lat>bN)bN=lat;if(lon<bO)bO=lon;if(lon>bE)bE=lon;
        }
        if(np>1)g.push(pts);                    // de un solo punto no se pinta nada
      }
      if(g.length)grupos.push(g);
    }
    c.p=fin;                                     // el tamaño manda: así nunca se desincroniza
    if(grupos.length)ways.push({capa,tags,nombre,grupos,bb:[bS,bO,bN,bE]});
  }
  return {pois,ways,cum,zMin:iv.zMin,agua:false};
}

/* --- Estilo ---------------------------------------------------------------
   Paleta clara, parecida a un topográfico, para que encima se sigan viendo la
   traza, los puntos del rutómetro y el cursor. */
const MF_TIERRA='#f6f4f0', MF_AGUA='#a9cfe6';
/* [qué etiquetas, relleno, borde, altura].
   La altura es el orden de apilado y manda sobre el tamaño: lo que va encima de
   qué tiene que salir igual en todas las teselas. Ordenar solo por superficie
   daría resultados distintos a cada lado de una junta, porque el formato recorta
   los polígonos por tesela y el trozo grande cae a un lado y el pequeño al otro:
   se veía una costura. A igual altura sí decide el tamaño, de mayor a menor. */
const MF_RELLENOS=[
  /* «sea» y «nosea» son los fondos que mete el propio Mapsforge para saber dónde
     hay mar y dónde tierra; van los primeros, debajo de todo lo demás. */
  [/^natural=sea$/,MF_AGUA,null,-2],
  [/^natural=nosea$/,MF_TIERRA,null,-1],
  [/^(natural=(water|bay|strait|wetland|coastline)|waterway=(riverbank|dock)|landuse=(reservoir|basin))$/,MF_AGUA,null,7],
  [/^(natural=(wood|scrub)|landuse=(forest|wood))$/,'#c8ddaf',null,3],
  [/^(landuse=(meadow|grass|farmland|farm|farmyard|allotments|orchard|vineyard|greenhouse_horticulture)|natural=(heath|grassland|fell))$/,'#e5edd4',null,2],
  [/^(leisure=(park|garden|golf_course|nature_reserve|common)|landuse=(village_green|recreation_ground))$/,'#d3e9c2',null,5],
  [/^leisure=(pitch|sports_centre|stadium|track)$/,'#c7e3c0',null,6],
  [/^(natural=(sand|beach)|landuse=quarry)$/,'#f3e9c6',null,4],
  [/^natural=(glacier|bare_rock|scree|rock|cliff)$/,'#eceaea',null,4],
  [/^landuse=(cemetery|grave_yard)$/,'#d7ded0',null,5],
  [/^(landuse=(industrial|retail|commercial|construction|brownfield|greenfield|landfill|railway)|amenity=parking)$/,'#ece5df',null,1],
  [/^landuse=(residential|military)$/,'#f1efed',null,1],
  [/^aeroway=(aerodrome|apron|terminal)$/,'#e6e3ee',null,5],
  [/^building/,'#d5cabf','#b1a396',8],
  [/^(place=|amenity=|man_made=|historic=|tourism=)/,'#ebe8e4',null,0]
];
// vía → [relleno, borde, ancho base, prioridad de pintado]
const MF_VIAS={
  'highway=motorway':['#e79ba9','#c8697d',6.2,90],
  'highway=motorway_link':['#e79ba9','#c8697d',4.0,89],
  'highway=trunk':['#f7ab90','#cf7f66',5.6,88],
  'highway=trunk_link':['#f7ab90','#cf7f66',3.8,87],
  'highway=primary':['#fbcd94','#c9a065',5.2,86],
  'highway=primary_link':['#fbcd94','#c9a065',3.6,85],
  'highway=secondary':['#f4f5b4','#bdbe84',4.6,84],
  'highway=secondary_link':['#f4f5b4','#bdbe84',3.3,83],
  'highway=tertiary':['#ffffff','#b9bdb7',4.2,82],
  'highway=tertiary_link':['#ffffff','#b9bdb7',3.1,81],
  'highway=unclassified':['#ffffff','#c2c6c0',3.6,78],
  'highway=residential':['#ffffff','#c8ccc6',3.6,77],
  'highway=living_street':['#f0f0ef','#c8ccc6',3.2,76],
  'highway=service':['#ffffff','#d2d6d0',2.3,72],
  'highway=pedestrian':['#eeeade','#c9c3b4',2.6,70],
  'highway=road':['#e0e0e0','#bdbdbd',3.0,70],
  'highway=track':['#b58e4e',null,1.9,60],
  'highway=bridleway':['#9c7a48',null,1.5,58],
  'highway=path':['#8a7a5e',null,1.4,56],
  'highway=footway':['#c08a86',null,1.4,55],
  'highway=cycleway':['#5b6fc0',null,1.5,57],
  'highway=steps':['#c08a86',null,1.8,54],
  'railway=rail':['#5d6360',null,2.0,66],
  'railway=light_rail':['#7a807d',null,1.6,65],
  'railway=narrow_gauge':['#7a807d',null,1.6,65],
  'railway=subway':['#8a908d',null,1.4,64],
  'railway=tram':['#8a908d',null,1.2,63],
  'waterway=river':['#93c4dd',null,2.6,40],
  'waterway=canal':['#93c4dd',null,2.2,39],
  'waterway=stream':['#9dcbe2',null,1.5,38],
  'waterway=ditch':['#a6d0e4',null,1.1,37],
  'waterway=drain':['#a6d0e4',null,1.1,37],
  'aeroway=runway':['#d3cfe0',null,7.0,50],
  'aeroway=taxiway':['#ddd9e8',null,3.0,49],
  'boundary=administrative':['#b18cc0',null,1.2,30],
  'natural=coastline':['#7fb0cc',null,1.2,45]
};
const MF_DISC={'highway=track':[5,4],'highway=path':[4,3],'highway=footway':[3,3],
  'highway=bridleway':[5,3],'highway=steps':[2,3],'highway=cycleway':[5,3],
  'boundary=administrative':[7,4],'waterway=ditch':[4,3],'waterway=drain':[4,3]};

function mfRelleno(tags){
  for(const t of tags)for(const r of MF_RELLENOS)if(r[0].test(t))return r;
  return null;
}
function mfVia(tags){
  for(const t of tags){const v=MF_VIAS[t];if(v)return [v,t];}
  // las curvas de nivel de los mapas de OpenAndroMaps vienen con su propia etiqueta
  for(const t of tags)if(/^contour/.test(t)||/^ele=/.test(t))return [['#c8ab8a',null,0.7,10],t];
  return null;
}
const MF_LUGARES={'place=city':[15,0],'place=town':[13.5,9],'place=village':[12,11],
  'place=suburb':[11.5,12],'place=hamlet':[11,13],'place=locality':[10.5,14],
  'place=island':[12,10],'natural=peak':[10.5,12],'place=isolated_dwelling':[10,14]};

/* --- Capa de Leaflet que pinta las teselas a mano -------------------------- */
const TileMapsforge=L.GridLayer.extend({
  createTile:function(coords,done){
    const lienzo=document.createElement('canvas');
    const S=this.getTileSize().x, r=Math.min(2,window.devicePixelRatio||1);
    lienzo.width=S*r;lienzo.height=S*r;
    this._pintar(lienzo,coords,S,r).then(()=>done(null,lienzo)).catch(()=>done(null,lienzo));
    return lienzo;
  },
  _pintar:async function(lienzo,coords,S,r){
    const mf=this.options.mf, z=coords.z;
    const ctx=lienzo.getContext('2d');
    ctx.scale(r,r);
    ctx.fillStyle=MF_TIERRA;ctx.fillRect(0,0,S,S);
    const iv=mf.intervaloDe(z);
    const zq=Math.max(iv.zMin,Math.min(z,iv.zMax));   // zoom con el que se filtra el bloque
    // teselas del zoom base que caen dentro de la pedida
    const lista=[];
    if(z<=iv.base){
      const k=Math.pow(2,iv.base-z);
      const x0=Math.max(iv.xMin,coords.x*k), x1=Math.min(iv.xMax,coords.x*k+k-1);
      const y0=Math.max(iv.yMin,coords.y*k), y1=Math.min(iv.yMax,coords.y*k+k-1);
      for(let by=y0;by<=y1&&lista.length<400;by++)
        for(let bx=x0;bx<=x1&&lista.length<400;bx++)lista.push([bx,by]);
    }else{
      const k=Math.pow(2,z-iv.base);
      lista.push([Math.floor(coords.x/k),Math.floor(coords.y/k)]);
    }
    if(!lista.length)return;
    // proyección: de grados a píxeles dentro de esta tesela
    const n=Math.pow(2,z), esc=n*S;
    const ox=coords.x*S, oy=coords.y*S;
    const aX=lon=>(lon+180)/360*esc-ox;
    const aY=lat=>{
      const s=Math.sin(Math.max(-85.05,Math.min(85.05,lat))*Math.PI/180);
      return (0.5-Math.log((1+s)/(1-s))/(4*Math.PI))*esc-oy;
    };
    const datos=[];
    for(const [bx,by] of lista){
      const d=await mf.bloque(iv,bx,by);
      if(d)datos.push(d);
    }
    if(!datos.length)return;
    if(datos.every(d=>d.agua&&!d.ways.length)){ctx.fillStyle=MF_AGUA;ctx.fillRect(0,0,S,S);return;}

    // recuadro de la tesela con un margen: lo que no lo toca ni se mira
    const lonO=mfXaLon(coords.x,z), lonE=mfXaLon(coords.x+1,z);
    const latN=mfYaLat(coords.y,z), latS=mfYaLat(coords.y+1,z);
    const mg=(lonE-lonO)*0.06;
    const areas=[],lineas=[],etiquetas=[];
    for(const d of datos){
      if(d.agua){ctx.fillStyle=MF_AGUA;ctx.fillRect(0,0,S,S);}
      const i=Math.max(0,Math.min(d.cum.length-1,zq-d.zMin));
      const nW=d.cum.length?d.cum[i][1]:0, nP=d.cum.length?d.cum[i][0]:0;
      for(let k=0;k<nW&&k<d.ways.length;k++){
        const w=d.ways[k];
        const bb=w.bb;
        if(bb&&(bb[2]<latS-mg||bb[0]>latN+mg||bb[3]<lonO-mg||bb[1]>lonE+mg))continue;
        const rel=mfRelleno(w.tags);
        const a0=w.grupos[0][0];
        // cerrado = el último punto vuelve al primero (con holgura: son sumas de deltas)
        const cerrado=a0.length>=8&&Math.abs(a0[0]-a0[a0.length-2])<1e-9
                                 &&Math.abs(a0[1]-a0[a0.length-1])<1e-9;
        const via=mfVia(w.tags);
        if(rel&&(cerrado||!via))areas.push([w,rel]);
        else if(via)lineas.push([w,via[0]]);
        else if(rel)areas.push([w,rel]);
      }
      for(let k=0;k<nP&&k<d.pois.length;k++){
        const p=d.pois[k];
        if(!p.nombre)continue;
        for(const t of p.tags){const e=MF_LUGARES[t];
          if(e&&z>=e[1]){etiquetas.push([p,e[0]]);break;}}
      }
    }
    const traza=pts=>{
      ctx.beginPath();
      ctx.moveTo(aX(pts[1]),aY(pts[0]));
      for(let i=2;i<pts.length;i+=2)ctx.lineTo(aX(pts[i+1]),aY(pts[i]));
    };
    const superficie=pts=>{let s=0;
      for(let i=0,j=pts.length-2;i<pts.length;j=i,i+=2)s+=(pts[j+1]-pts[i+1])*(pts[j]+pts[i]);
      return Math.abs(s);};
    // primero la altura del estilo; a igualdad, los grandes debajo de los pequeños
    for(const a of areas)a[2]=superficie(a[0].grupos[0][0]);
    areas.sort((a,b)=>(a[1][3]-b[1][3])||(b[2]-a[2]));
    for(const [w,est] of areas){
      const col=est[1],bor=est[2];
      ctx.fillStyle=col;
      for(const g of w.grupos){          // cada grupo aparte: sus huecos son suyos
        ctx.beginPath();
        for(const an of g){              // el 1.º es el contorno, los demás abren huecos
          ctx.moveTo(aX(an[1]),aY(an[0]));
          for(let i=2;i<an.length;i+=2)ctx.lineTo(aX(an[i+1]),aY(an[i]));
          ctx.closePath();
        }
        ctx.fill('evenodd');
        if(bor&&z>=15){ctx.strokeStyle=bor;ctx.lineWidth=z>=17?0.9:0.6;ctx.stroke();}
      }
    }
    // el grosor crece con el zoom: a lo lejos finas, de cerca anchas
    const k=z>=18?1.9:z>=17?1.55:z>=16?1.25:z>=14?1:z>=12?0.8:0.62;
    lineas.sort((a,b)=>(a[1][3]-b[1][3])||((a[0].capa||0)-(b[0].capa||0)));
    ctx.lineCap='round';ctx.lineJoin='round';
    for(const paso of [0,1]){              // 1.ª pasada el borde, 2.ª el relleno
      for(const [w,est] of lineas){
        const [col,bor,anch,pri]=est;
        if(paso===0&&!bor)continue;
        const an=anch*k;
        ctx.setLineDash([]);
        if(paso===0){ctx.strokeStyle=bor;ctx.lineWidth=an+1.6;}
        else{
          ctx.strokeStyle=col;ctx.lineWidth=Math.max(0.5,an);
          const dd=w.tags.map(t=>MF_DISC[t]).find(Boolean);
          if(dd)ctx.setLineDash([dd[0]*k,dd[1]*k]);
        }
        for(const g of w.grupos)for(const anillo of g){traza(anillo);ctx.stroke();}
      }
    }
    ctx.setLineDash([]);
    /* Nombres de poblaciones y cumbres, con halo para que se lean sobre todo.
       En zona de montaña las cumbres se amontonan, así que se pintan primero las
       importantes —el tamaño de letra las ordena— y se descarta la que pisaría a
       otra ya puesta. Cada tesela decide por su cuenta; como el reparto depende
       solo de las coordenadas, las vecinas llegan al mismo resultado. */
    if(etiquetas.length){
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.lineJoin='round';
      etiquetas.sort((a,b)=>b[1]-a[1]);
      const puestas=[];
      for(const [p,tam] of etiquetas){
        const X=aX(p.lon), Y=aY(p.lat);
        if(X<-60||X>S+60||Y<-20||Y>S+20)continue;
        ctx.font='700 '+tam+'px Montserrat,system-ui,sans-serif';
        const an=ctx.measureText(p.nombre).width/2+2, al=tam*0.7;
        if(puestas.some(q=>Math.abs(q[0]-X)<q[2]+an&&Math.abs(q[1]-Y)<q[3]+al))continue;
        puestas.push([X,Y,an,al]);
        ctx.strokeStyle='rgba(255,255,255,.92)';ctx.lineWidth=3;
        ctx.strokeText(p.nombre,X,Y);
        ctx.fillStyle='#2b332e';ctx.fillText(p.nombre,X,Y);
      }
    }
  }
});

async function importarMapsforge(file){
  aviso('Abriendo mapa vectorial sin conexión…',3000);
  const mf=await mfAbrir(file);
  const nombre=file.name.replace(/\.(osm\.)?map$/i,'');
  const capa=new TileMapsforge({mf,tileSize:256,minZoom:0,maxZoom:20,
    updateWhenZooming:false,keepBuffer:1,
    attribution:'© OpenStreetMap · '+(mf.creadoPor||'Mapsforge')});
  const nom=nombre+' (vectorial offline)';
  BASES.push({nom,capa});
  const r=document.createElement('label');r.className='base-opt';
  r.innerHTML=`<input type="radio" name="base"><span>${nom}</span>`;r.dataset.nom=nom;
  r.querySelector('input').addEventListener('change',()=>switchBase(BASES.find(b=>b.nom===nom)));
  listaBases.appendChild(r);
  seleccionarBase(nom);
  map.fitBounds(mf.bounds);
  aviso(`Mapa vectorial "${nombre}" listo · zoom ${mf.zoomMin}–${mf.zoomMax}`,6000);
  return mf;
}

/* ===================== RUTÓMETRO EN EXCEL (.xlsx) =====================
   Un .xlsx es un ZIP con XML dentro. Se lee con DecompressionStream, nativo del
   navegador, para no cargar otra librería. Formato esperado:
     A = Leyenda (símbolos como imágenes ancladas)  B = Punto Km  C = Itinerario
   Los símbolos van anclados a la fila, no en la celda, así que hay que cruzar
   drawing1.xml (fila → imagen) con las filas de la hoja. */
// fijado = guardado y bloqueado; capaId = track de la etapa al que pertenece
// desfase = calibración en km entre los puntos del rutómetro y la traza del GPX
// foco = clave de la casilla pinchada en el itinerario, la del punto rojo del mapa
const RUTOM={datos:null,capa:null,nombre:'',origen:'',
  guardado:false,fijado:false,capaId:'',desfase:0,foco:''};
/* El rutómetro y el GPX casi nunca miden lo mismo: el mismo punto aparece en el
   km 12,0 del itinerario y en el 12,6 de la traza. El desfase corrige eso sin
   tocar los km impresos —que son los que el usuario lleva en el papel—: lo que
   se corrige es dónde se sitúa cada punto sobre la traza y cuánto falta para
   llegar. rutomKmT(f) da el km "de traza" de una fila; f.km sigue siendo el suyo. */
function rutomDes(){return isFinite(RUTOM.desfase)?RUTOM.desfase:0;}
function rutomKmT(f){return f.km+rutomDes();}

/* --- Seguir la ruta (botón ▶) ----------------------------------------------
   En marcha no interesa el rutómetro entero, sino lo que viene: con el
   seguimiento puesto y estando sobre la traza, lo ya pasado desaparece —de la
   lista y del mapa— y solo quedan los puntos por delante. El que está a menos
   de AVISO_M metros parpadea en amarillo para que se vea sin mirar fijamente. */
let siguiendoRuta=false;
const SEG_CORREDOR=250;   // m: más lejos de la traza no se da por «sobre la ruta»
const AVISO_M=200;        // m: a partir de aquí el punto avisa
function distanciaATraza(){
  if(!miPos||!rutaActivaOK())return Infinity;
  return miPos.distanceTo(rutaCoords[nearestIdx(miPos)]);
}
function enRuta(){return distanciaATraza()<=SEG_CORREDOR;}
// true solo cuando el filtrado debe aplicarse de verdad
function segActivo(){return siguiendoRuta&&rutomPosD()!=null&&enRuta();}

async function zipLeer(buf){
  const dv=new DataView(buf),u8=new Uint8Array(buf);
  let eocd=-1;
  for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-66000);i--){if(dv.getUint32(i,true)===0x06054b50){eocd=i;break;}}
  if(eocd<0)throw new Error('no parece un archivo .xlsx válido');
  const nEnt=dv.getUint16(eocd+10,true),cdOff=dv.getUint32(eocd+16,true);
  const ent={};let p=cdOff;
  for(let k=0;k<nEnt;k++){
    const metodo=dv.getUint16(p+10,true),compSize=dv.getUint32(p+20,true);
    const nLen=dv.getUint16(p+28,true),eLen=dv.getUint16(p+30,true),cLen=dv.getUint16(p+32,true);
    const lho=dv.getUint32(p+42,true);
    const nombre=new TextDecoder().decode(u8.subarray(p+46,p+46+nLen));
    ent[nombre]={metodo,compSize,lho};
    p+=46+nLen+eLen+cLen;
  }
  return {
    async raw(nombre){
      const e=ent[nombre];if(!e)return null;
      // el header local tiene sus propias longitudes de nombre y extra
      const nLen=dv.getUint16(e.lho+26,true),eLen=dv.getUint16(e.lho+28,true);
      const ini=e.lho+30+nLen+eLen;
      const datos=u8.subarray(ini,ini+e.compSize);
      if(e.metodo===0)return datos;                       // almacenado sin comprimir
      const ds=new DecompressionStream('deflate-raw');
      const blob=await new Response(new Blob([datos]).stream().pipeThrough(ds)).arrayBuffer();
      return new Uint8Array(blob);
    },
    async texto(n){const b=await this.raw(n);return b?new TextDecoder().decode(b):null;},
    lista(){return Object.keys(ent);}
  };
}

function xmlDoc(s){return new DOMParser().parseFromString(s,'application/xml');}

async function parsearRutometro(file){
  const zip=await zipLeer(await file.arrayBuffer());
  // 1) cadenas compartidas
  const ssTxt=await zip.texto('xl/sharedStrings.xml');
  const shared=[];
  if(ssTxt)for(const si of xmlDoc(ssTxt).getElementsByTagName('si')){
    let t='';for(const n of si.getElementsByTagName('t'))t+=n.textContent;shared.push(t);
  }
  // 2) celdas de la hoja
  const hojas=zip.lista().filter(n=>/^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
  if(!hojas.length)throw new Error('el Excel no tiene hojas');
  const sh=xmlDoc(await zip.texto(hojas[0]));
  const celdas={};
  for(const c of sh.getElementsByTagName('c')){
    const ref=c.getAttribute('r'),tipo=c.getAttribute('t');
    const m=/^([A-Z]+)(\d+)$/.exec(ref||'');if(!m)continue;
    let v='';
    if(tipo==='inlineStr'){const is=c.getElementsByTagName('t')[0];v=is?is.textContent:'';}
    else{const vn=c.getElementsByTagName('v')[0];if(!vn)continue;
      v=tipo==='s'?(shared[+vn.textContent]||''):vn.textContent;}
    (celdas[+m[2]]=celdas[+m[2]]||{})[m[1]]=v;
  }
  // 3) símbolos: fila → imágenes (vía drawing + sus rels)
  const porFila={};
  const shRels=await zip.texto(hojas[0].replace('worksheets/','worksheets/_rels/')+'.rels');
  let drawPath=null;
  if(shRels)for(const r of xmlDoc(shRels).getElementsByTagName('Relationship'))
    if((r.getAttribute('Target')||'').includes('drawing'))
      drawPath='xl/'+r.getAttribute('Target').replace(/^\.\.\//,'');
  if(drawPath){
    const dRelsTxt=await zip.texto(drawPath.replace(/([^/]+)$/,'_rels/$1.rels'));
    const rmap={};
    if(dRelsTxt)for(const r of xmlDoc(dRelsTxt).getElementsByTagName('Relationship'))
      rmap[r.getAttribute('Id')]='xl/'+r.getAttribute('Target').replace(/^\.\.\//,'');
    const dd=xmlDoc(await zip.texto(drawPath));
    const cacheImg={};
    const anclas=[...dd.getElementsByTagName('xdr:oneCellAnchor'),
                  ...dd.getElementsByTagName('xdr:twoCellAnchor'),
                  ...dd.getElementsByTagName('oneCellAnchor'),
                  ...dd.getElementsByTagName('twoCellAnchor')];
    for(const a of anclas){
      const from=a.getElementsByTagName('xdr:from')[0]||a.getElementsByTagName('from')[0];
      if(!from)continue;
      const rowN=from.getElementsByTagName('xdr:row')[0]||from.getElementsByTagName('row')[0];
      if(!rowN)continue;
      const fila=+rowN.textContent+1;
      const blip=a.getElementsByTagName('a:blip')[0]||a.getElementsByTagName('blip')[0];
      if(!blip)continue;
      const rid=blip.getAttribute('r:embed')||blip.getAttribute('embed');
      const ruta=rmap[rid];if(!ruta)continue;
      if(!cacheImg[ruta]){
        const b=await zip.raw(ruta);if(!b)continue;
        const ext=(ruta.split('.').pop()||'png').toLowerCase();
        let bin='';for(let i=0;i<b.length;i++)bin+=String.fromCharCode(b[i]);
        cacheImg[ruta]='data:image/'+(ext==='jpg'?'jpeg':ext)+';base64,'+btoa(bin);
      }
      (porFila[fila]=porFila[fila]||[]).push(cacheImg[ruta]);
    }
  }
  // 4) filas útiles: las que tienen Punto Km numérico
  const filas=[];
  for(const nf of Object.keys(celdas).map(Number).sort((a,b)=>a-b)){
    const c=celdas[nf];
    const kmTxt=(c.B||'').toString().replace(',','.').trim();
    const km=parseFloat(kmTxt);
    const texto=(c.C||'').toString().trim();
    if(!isFinite(km))continue;                 // cabecera y filas sueltas fuera
    filas.push({fila:nf,km,texto,iconos:porFila[nf]||[]});
  }
  if(!filas.length)throw new Error('no se encontró ninguna fila con "Punto Km"');
  return filas;
}

// Caché de símbolos para el canvas del perfil (redibuja al terminar de cargar)
const _rutomImgs={};
function rutomImg(src){
  if(_rutomImgs[src])return _rutomImgs[src];
  const im=new Image();
  im.onload=()=>{if(perfil)dibujarPerfilChart();};
  im.src=src;_rutomImgs[src]=im;return im;
}
/* El primer icono es la maniobra y los siguientes, las señales de peligro que el
   rutómetro pone dentro del itinerario. Van todos en fila, apoyados en la misma
   línea y con el punto kilométrico debajo; las señales, parpadeando (parp[i]) y
   más grandes que las flechas de maniobra. */
function rutomIcono(srcs,km,parp){
  const lista=(Array.isArray(srcs)?srcs:[srcs]).filter(Boolean).slice(0,4);
  if(!lista.length)return rutomIconoSimple(km);
  const D=24,DG=52,SEP=2,ALTO_KM=16;         // DG: la ventana redonda de las señales
  const esSenal=i=>!!(parp&&parp[i]);
  const an=lista.reduce((t,s,i)=>t+(esSenal(i)?DG:D),0)+(lista.length-1)*SEP;
  const alto=lista.some((s,i)=>esSenal(i))?DG:D;
  const piezas=lista.map((s,i)=>
    `<span class="rut-ic${esSenal(i)?' rut-parp':''}"><img src="${s}" alt=""></span>`).join('');
  return L.divIcon({className:'',iconSize:[an,alto+ALTO_KM],iconAnchor:[an/2,alto+2],
    popupAnchor:[0,-(alto+2)],
    html:`<div class="rut-chapa" style="width:${an}px;height:${alto}px">${piezas}<b>${km.toFixed(1)}</b></div>`});
}
function rutomIconoSimple(km){
  return L.divIcon({className:'',iconSize:[42,24],iconAnchor:[21,12],popupAnchor:[0,-12],
    html:`<div style="background:#1f4a2b;color:#fff;font:700 11px Montserrat,system-ui;text-align:center;
      border:2px solid #fff;border-radius:6px;padding:2px 0;box-shadow:0 2px 5px rgba(0,0,0,.45)">${km.toFixed(1)}</div>`});
}

function rutomPintar(){
  if(RUTOM.capa){map.removeLayer(RUTOM.capa);RUTOM.capa=null;}
  if(!RUTOM.datos)return;
  if(!rutaActivaOK()){aviso('Importa primero la ruta (GPX) para situar el rutómetro',5000);return;}
  RUTOM.capa=L.layerGroup().addTo(map);
  const total=rutaCum[rutaCum.length-1];
  // El rutómetro y el GPX rara vez miden exactamente igual. Se admite un desfase
  // razonable (1% de la ruta, mínimo 500 m) pegando el punto al final de la traza;
  // solo se descarta lo que se salga de ahí, que ya indica un GPX que no casa.
  const margen=Math.max(500,total*0.01);
  // siguiendo la ruta, del mapa también se quitan las señales que quedan atrás
  const posD=segActivo()?rutomPosD():null;
  let fuera=0;
  for(const f of RUTOM.datos){
    const m=rutomKmT(f)*1000;                // con la calibración ya aplicada
    if(m>total+margen||m<-margen){fuera++;continue;}
    if(posD!=null&&m-posD<-50)continue;      // ya pasado: fuera del mapa
    const ll=puntoEnPK(Math.min(m,total));if(!ll)continue;
    f.ll=ll;   // se guarda siempre: el itinerario de la derecha centra el mapa aquí
    // En el mapa solo van las señales de tráfico. Las flechas de maniobra (giro a
    // izquierda, a derecha, todo recto) se quedan únicamente en el itinerario de
    // la derecha, para no llenar la traza de flechas. Cuando el rutómetro no
    // distingue unas de otras (los de Excel no traen esa marca) se pintan todas.
    const sabeCuales=Array.isArray(f.parp)&&f.parp.length===(f.iconos||[]).length;
    const lista=sabeCuales?f.iconos.filter((s,i)=>f.parp[i]):(f.iconos||[]);
    if(sabeCuales&&!lista.length)continue;     // fila solo de maniobra: fuera del mapa
    const parp=sabeCuales?lista.map(()=>true):f.parp;
    const icon=lista.length?rutomIcono(lista,f.km,parp):rutomIconoSimple(f.km);
    const imgs=lista.map(s=>`<img src="${s}" style="max-width:26px;max-height:26px;margin-right:4px;vertical-align:middle">`).join('');
    L.marker(ll,{icon,zIndexOffset:700})
      .bindPopup(`<div style="min-width:150px">${imgs}<b>Km ${f.km.toFixed(1)}</b><br>${f.texto||'—'}</div>`)
      .addTo(RUTOM.capa);
  }
  RUTOM.fuera=fuera;
}

/* --- Punto rojo de foco -----------------------------------------------------
   Pinchar una casilla del itinerario lleva el mapa a su sitio y deja allí, sobre
   la traza, un punto rojo intermitente hasta que se pincha otra casilla —o la
   misma otra vez, que lo apaga—. Va suelto sobre el mapa, no dentro de
   RUTOM.capa, para que repintar el rutómetro no se lo lleve por delante. */
let rutomFocoMk=null;
/* rutomPintar solo guarda el ll de las filas que pinta, así que para las demás
   —las que quedan atrás siguiendo la ruta— se sitúa aquí desde su km de traza. */
function rutomFocoLL(f){
  if(f.ll)return f.ll;
  if(!rutaActivaOK())return null;
  const total=rutaCum[rutaCum.length-1];
  return puntoEnPK(Math.max(0,Math.min(f.kmT*1000,total)));
}
function rutomFocoQuitar(){
  if(rutomFocoMk){map.removeLayer(rutomFocoMk);rutomFocoMk=null;}
  RUTOM.foco='';
  document.querySelectorAll('.rutom-row.sel').forEach(r=>r.classList.remove('sel'));
}
function rutomFocoPoner(f){
  const ll=rutomFocoLL(f);
  if(!ll){aviso('Ese punto no se puede situar sobre la traza',3000);return;}
  rutomFocoQuitar();
  RUTOM.foco=f.clave;
  // zIndexOffset alto: por encima de las chapas del rutómetro (700) y de los
  // puntos kilométricos, que están justo debajo y si no se lo comen
  rutomFocoMk=L.marker(ll,{
    icon:L.divIcon({className:'',iconSize:[60,60],iconAnchor:[30,30],
      html:'<div class="rutom-foco"><b></b><u></u><i></i></div>'}),
    zIndexOffset:10000,interactive:false,keyboard:false}).addTo(map);
  if(f._row)f._row.classList.add('sel');
  // sin alejar lo que ya estuviera ampliado, y soltando el centrado en el GPS
  map.setView(ll,Math.max(map.getZoom(),15));
  seguir=false;btnRecentrar.classList.remove('activo');
}

function rutomBorrar(){
  if(rutomBloqueado('quitarlo'))return;
  if(RUTOM.capa){map.removeLayer(RUTOM.capa);RUTOM.capa=null;}
  RUTOM.datos=null;RUTOM.nombre='';RUTOM.origen='';RUTOM.desfase=0;
  rutomOlvidar();
  renderRutometro();renderDerecha();refrescarItin();
  if(perfil)dibujarPerfilChart();
  aviso('Rutómetro eliminado',2500);
}

/* Botón ▶ / ⏹: enciende y apaga el seguimiento de la ruta */
const btnStart=document.getElementById('btn-start');
function pintarBotonStart(){
  const btnStart=document.getElementById('btn-start');if(!btnStart)return;
  btnStart.classList.toggle('activo',siguiendoRuta);
  // en amarillo mientras sigue puesto pero aún no se aplica (sin GPS o fuera de la traza)
  btnStart.classList.toggle('buscando',siguiendoRuta&&!segActivo());
  btnStart.textContent=siguiendoRuta?'⏹':'▶';
  btnStart.title=siguiendoRuta
    ? 'Parar el seguimiento y ver el itinerario completo'
    : 'Empezar a seguir la ruta: solo se verán los puntos que tienes por delante';
}
btnStart.addEventListener('click',()=>{
  if(!siguiendoRuta){
    if(!rutaActivaOK()){aviso('No hay ninguna ruta activa que seguir',4000);return;}
    siguiendoRuta=true;
    seguir=true;btnRecentrar.classList.add('activo');
    if(watchId==null)iniciarGPS();
    if(!miPos)aviso('Siguiendo la ruta. Esperando al GPS: en cuanto te sitúe, el itinerario dejará solo lo que tengas por delante.',6000);
    else if(!enRuta())aviso(`Siguiendo la ruta, pero estás a ${Math.round(distanciaATraza())} m de la traza. Al ponerte sobre ella se filtrará el itinerario.`,6500);
    else aviso('Siguiendo la ruta: solo verás los puntos que tienes por delante',4500);
  }else{
    siguiendoRuta=false;
    aviso('Seguimiento parado: vuelve el itinerario completo',3500);
  }
  pintarBotonStart();
  RUTOM.sig='';                       // obliga a rehacer la lista
  renderRutometro();renderDerecha();rutomPintar();
});
pintarBotonStart();

/* ===== Itinerario: la etapa entera, ya cuadrada y portátil ==================
   Un itinerario es lo que queda cuando la traza y el rutómetro ya casan: la
   línea del GPX, las filas del rutómetro con sus símbolos, el desfase de la
   calibración, los puntos marcados a mano y un nombre. Se exporta a un .json
   para pasarlo a otro móvil y verlo allí igual, sin volver a importar el GPX ni
   el PDF ni repetir la calibración.
   Los símbolos van en una tabla aparte y las filas los referencian por número:
   el mismo icono se repite en decenas de filas y guardarlo una sola vez deja el
   archivo en una fracción de lo que ocuparía. */
const ITIN_TIPO='rangerviewer-itinerario';

function itinNombre(){
  return (RUTOM.nombre||'').trim()
    ||((currentRoute&&currentRoute.nombre)||'').trim()
    ||'Itinerario';
}
function itinSerializar(){
  if(!rutaActivaOK())throw new Error('no hay ninguna traza cargada');
  if(!RUTOM.datos||!RUTOM.datos.length)throw new Error('no hay ningún rutómetro cargado');
  const tabla=[],idx=new Map();
  const ref=u=>{if(!idx.has(u)){idx.set(u,tabla.length);tabla.push(u);}return idx.get(u);};
  const filas=RUTOM.datos.map((f,i)=>({
    fila:f.fila||i+1,km:f.km,texto:f.texto||'',
    ic:(f.iconos||[]).map(ref),parp:(f.parp||[]).map(Boolean),
    maniobra:!!f.maniobra,nMan:f.nMan||0,nAvi:f.nAvi||0}));
  // capas de solo puntos: lo que se ha ido marcando sobre la etapa. La capa de
  // la traza no entra aquí, que va aparte y se recrea al abrir el itinerario.
  const puntos=[];
  for(const id in capas){
    const c=capas[id];
    if(currentRoute&&currentRoute.capaId===id)continue;
    if(c.items.length&&c.items.every(it=>it.type&&it.type.includes('Point')))
      puntos.push({nombre:c.nombre,color:c.color,geojson:c.geojson});
  }
  return {tipo:ITIN_TIPO,v:1,nombre:itinNombre(),fecha:Date.now(),
    desfase:rutomDes(),origen:RUTOM.origen||'',
    traza:{nombre:(currentRoute&&currentRoute.nombre)||itinNombre(),
      coords:rutaCoords.map(p=>[+p.lat.toFixed(6),+p.lng.toFixed(6)])},
    iconos:tabla,filas,puntos};
}
function exportarItinerario(){
  let reg;
  try{reg=itinSerializar();}
  catch(e){aviso('No se puede exportar el itinerario: '+e.message,5000);return;}
  const txt=JSON.stringify(reg);
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([txt],{type:'application/json'}));
  a.href=url;
  a.download=(reg.nombre||'itinerario').replace(/[\\/:*?"<>|]+/g,'-').trim()+'.json';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),8000);
  aviso(`Itinerario «${reg.nombre}» exportado: ${reg.filas.length} puntos, `
    +`${(reg.traza.coords.length)} puntos de traza, ${(txt.length/1024).toFixed(0)} KB`,6500);
}
async function importarItinerario(file){
  let reg;
  try{reg=JSON.parse(await file.text());}
  catch(e){throw new Error('no es un itinerario: el archivo no es JSON válido');}
  cargarItinerario(reg);
}
function cargarItinerario(reg){
  if(!reg||reg.tipo!==ITIN_TIPO)
    throw new Error('no es un itinerario de rangerviewer');
  if(!reg.traza||!Array.isArray(reg.traza.coords)||reg.traza.coords.length<2)
    throw new Error('el itinerario no trae traza');
  if(rutomBloqueado('cargar otro itinerario'))return;
  // fuera la etapa anterior, que el itinerario trae la suya entera
  rutomOlvidar();
  if(RUTOM.capa){map.removeLayer(RUTOM.capa);RUTOM.capa=null;}
  RUTOM.datos=null;
  // la traza vuelve a ser una capa normal y se pone como ruta activa
  const nomTraza=reg.traza.nombre||reg.nombre||'Traza';
  const linea={type:'FeatureCollection',features:[{type:'Feature',
    properties:{name:nomTraza},
    geometry:{type:'LineString',coordinates:reg.traza.coords.map(c=>[c[1],c[0]])}}]};
  const idTraza=añadirCapaGeoJSON(linea,nomTraza,{fit:false});
  verComoRuta(idTraza);
  for(const p of (reg.puntos||[]))
    if(p&&p.geojson)añadirCapaGeoJSON(p.geojson,p.nombre||'Puntos',{fit:false,color:p.color});
  // y el rutómetro, recomponiendo los símbolos desde la tabla
  const tabla=reg.iconos||[];
  RUTOM.datos=(reg.filas||[]).map((f,i)=>({
    fila:f.fila||i+1,km:+f.km,texto:f.texto||'',
    iconos:(f.ic||[]).map(k=>tabla[k]).filter(Boolean),
    parp:(f.parp||[]).map(Boolean),
    maniobra:!!f.maniobra,nMan:f.nMan||0,nAvi:f.nAvi||0}));
  RUTOM.nombre=reg.nombre||'Itinerario';
  RUTOM.origen=reg.origen||'pdf';
  RUTOM.desfase=isFinite(+reg.desfase)?+reg.desfase:0;
  RUTOM.fijado=false;RUTOM.guardado=false;RUTOM.capaId=idTraza;
  rutomPintar();renderRutometro();renderDerecha();
  if(perfil)dibujarPerfilChart();
  rutomGuardar(false);          // en este dispositivo ya queda guardado
  aviso(`Itinerario «${RUTOM.nombre}» cargado: ${RUTOM.datos.length} puntos`
    +(rutomDes()?` · desfase ${rutomDes()>0?'+':''}${rutomDes().toFixed(1)} km`:''),6500);
}
/* Nombre del itinerario: se escribe en el panel y se guarda solo */
function refrescarItin(){
  const inp=document.getElementById('itin-nombre'),info=document.getElementById('itin-info');
  if(!inp||!info)return;
  if(document.activeElement!==inp)inp.value=RUTOM.nombre||'';
  const hay=!!(RUTOM.datos&&RUTOM.datos.length);
  if(!hay){info.textContent='Carga una traza y su rutómetro, o importa un itinerario ya preparado.';return;}
  const d=rutomDes();
  info.textContent=`${RUTOM.datos.length} puntos`
    +(rutaActivaOK()?` · traza de ${(rutaCum[rutaCum.length-1]/1000).toFixed(1)} km`:' · sin traza')
    +(d?` · desfase ${d>0?'+':''}${d.toFixed(1)} km`:'')
    +(RUTOM.guardado?' · guardado':'');
}
let _itinT=null;
document.getElementById('itin-nombre').addEventListener('input',e=>{
  RUTOM.nombre=e.target.value.trim();
  clearTimeout(_itinT);
  _itinT=setTimeout(()=>{rutomReguardar();refrescarItin();},700);   // sin escribir en disco a cada tecla
});
document.getElementById('btn-itin-exportar').addEventListener('click',exportarItinerario);
const fileItin=document.getElementById('file-itin');
document.getElementById('btn-itin-importar').addEventListener('click',()=>fileItin.click());
fileItin.addEventListener('change',async e=>{
  const f=(e.target.files||[])[0];
  if(f){try{await importarItinerario(f);}catch(err){aviso('Error en '+f.name+': '+err.message,6500);}}
  fileItin.value='';
});

/* ===== Simulador del itinerario =============================================
   Recorre la traza inventando posiciones y se las pasa a actualizarPosicion(),
   la misma puerta por la que entra el GPS de verdad. Así no simula una vista
   aparte: reacciona todo lo que reaccionaría en carretera —el itinerario se va
   vaciando por detrás, los puntos avisan en amarillo a 200 m, el mapa sigue al
   cursor, el mini perfil se mueve— porque es exactamente el mismo camino.
   El GPS real se apaga mientras tanto: dos posiciones a la vez se pelearían. */
const SIM={on:false,play:false,d:0,vel:120,zoom:0,t:null,ultimo:0,segPrevio:false,gpsPrevio:false,min:false};
/* Minimizar: encoge la barra sin parar nada. Recorrer una etapa entera lleva su
   rato y la barra tapa el mapa justo donde interesa mirar; así se aparta pero se
   siguen viendo los kilómetros y se puede pausar. Recuerda si la dejaste
   minimizada de una sesión a otra del simulador. */
function simMinimizar(v){
  SIM.min=!!v;
  const barra=document.getElementById('simbar');
  barra.classList.toggle('minimo',SIM.min);
  const b=document.getElementById('sim-min');
  b.textContent=SIM.min?'▲':'▁';
  b.title=SIM.min?'Volver a la barra completa':'Minimizar el simulador';
  // al cambiar de tamaño puede quedarse medio fuera si la habías arrastrado
  if(simArr.pos&&barra.style.display!=='none')simArr.colocar(simArr.pos.x,simArr.pos.y);
}
/* Zoom bloqueado: con min y max iguales el mapa no se mueve de ahí, ni a mano ni
   por programa. Las capas base llegan al 17-19, así que para bloquear por encima
   se les pone maxNativeZoom y estiran su última tesela en vez de dejarlo en gris. */
let _zoomPrev=null;
function simZoomBase(z){
  const b=baseActual;if(!b||!b.options)return;
  if(b._maxOrig===undefined){b._maxOrig=b.options.maxZoom;b._natOrig=b.options.maxNativeZoom;}
  const tope=b._maxOrig||19;
  if(z&&z>tope){b.options.maxNativeZoom=tope;b.options.maxZoom=z;}
  else{b.options.maxNativeZoom=b._natOrig;b.options.maxZoom=b._maxOrig;}
}
function simZoom(z){
  SIM.zoom=z;
  if(z){
    if(!_zoomPrev)_zoomPrev={min:map.getMinZoom(),max:map.getMaxZoom()};
    simZoomBase(z);
    map.setMinZoom(0);map.setMaxZoom(Math.max(z,_zoomPrev.max));
    map.setZoom(z);
    map.setMinZoom(z);map.setMaxZoom(z);
  }else{
    simZoomBase(0);
    if(_zoomPrev){map.setMinZoom(_zoomPrev.min);map.setMaxZoom(_zoomPrev.max);_zoomPrev=null;}
  }
  simPintar();
}
function simTotal(){return rutaActivaOK()?rutaCum[rutaCum.length-1]:0;}
function simPintar(){
  const total=simTotal();
  document.getElementById('sim-km').textContent=(SIM.d/1000).toFixed(1).replace('.',',')+' km';
  const s=document.getElementById('sim-pos');
  if(document.activeElement!==s)s.value=total>0?Math.round(SIM.d/total*1000):0;
  const b=document.getElementById('sim-play');
  b.textContent=SIM.play?'❚❚':'▶';b.classList.toggle('on',SIM.play);
  b.title=SIM.play?'Pausar':'Reproducir';
  document.getElementById('sim-info').textContent='de '+(total/1000).toFixed(1).replace('.',',')+' km';
  document.querySelectorAll('.sim-v').forEach(v=>v.classList.toggle('on',+v.dataset.v===SIM.vel));
  document.querySelectorAll('.sim-z').forEach(v=>v.classList.toggle('on',+v.dataset.z===SIM.zoom));
}
function simIr(d){
  const total=simTotal();if(!total)return;
  SIM.d=Math.max(0,Math.min(d,total));
  const ll=puntoEnPK(SIM.d);if(!ll)return;
  // rumbo: adónde apunta la traza aquí, para que la brújula gire como tocaría
  const ll2=puntoEnPK(Math.min(SIM.d+25,total));
  const h=(ll2&&SIM.d<total-1)?rumbo(ll,ll2):miHeading;
  actualizarPosicion(ll,h,SIM.play?SIM.vel:0);
  simPintar();
}
function simPausa(){SIM.play=false;if(SIM.t){clearInterval(SIM.t);SIM.t=null;}simPintar();}
function simPlay(){
  if(SIM.play)return;
  if(SIM.d>=simTotal()-1)SIM.d=0;        // al final, vuelve a empezar
  SIM.play=true;SIM.ultimo=Date.now();
  SIM.t=setInterval(()=>{
    const ahora=Date.now(),dt=(ahora-SIM.ultimo)/1000;SIM.ultimo=ahora;
    const total=simTotal();
    let d=SIM.d+SIM.vel/3.6*dt;
    if(d>=total){simIr(total);simPausa();aviso('Fin del recorrido simulado',4000);return;}
    simIr(d);
  },300);
  simPintar();
}
function simAbrir(){
  if(SIM.on)return;
  if(!rutaActivaOK()){aviso('Importa antes la traza para poder simular el itinerario',4500);return;}
  SIM.on=true;SIM.gpsPrevio=watchId!=null;SIM.segPrevio=siguiendoRuta;
  pararGPS();                            // que no se peleen la posición real y la inventada
  if(!siguiendoRuta){                    // se enciende el seguimiento: es lo que se quiere ver
    siguiendoRuta=true;pintarBotonStart();
  }
  seguir=true;btnRecentrar.classList.add('activo');
  const barra=document.getElementById('simbar');
  barra.style.display='block';
  simMinimizar(SIM.min);                 // como la dejaste: entera o encogida
  if(simArr.pos)simArr.colocar(simArr.pos.x,simArr.pos.y);   // donde la dejaste
  SIM.d=0;SIM.play=false;
  simIr(0);
  if(!SIM.zoom)map.setZoom(Math.max(map.getZoom(),14));
  aviso('Simulador: dale a ▶ o arrastra la barra para recorrer la etapa',5500);
}
function simCerrar(){
  if(!SIM.on)return;
  simPausa();SIM.on=false;
  if(SIM.zoom)simZoom(0);                // el mapa vuelve a moverse libre
  document.getElementById('simbar').style.display='none';
  if(!SIM.segPrevio){siguiendoRuta=false;pintarBotonStart();}
  // la posición simulada no es la tuya: se borra al salir
  if(coche){map.removeLayer(coche);coche=null;}
  miPos=null;miSpeed=0;reiniciarProgreso();
  document.getElementById('pie-coords').textContent='Lat: — Lng: —';
  RUTOM.sig='';renderRutometro();renderDerecha();rutomPintar();
  if(perfil)dibujarPerfilChart();
  if(SIM.gpsPrevio)iniciarGPS();
  aviso('Simulador cerrado',2500);
}
document.getElementById('btn-itin-simular').addEventListener('click',()=>{simAbrir();cerrarPanel();});
document.getElementById('sim-play').addEventListener('click',()=>{SIM.play?simPausa():simPlay();});
document.getElementById('sim-cerrar').addEventListener('click',simCerrar);
document.getElementById('sim-min').addEventListener('click',()=>simMinimizar(!SIM.min));
document.getElementById('sim-pos').addEventListener('input',e=>{
  const d=+e.target.value/1000*simTotal();   // se lee antes de pausar: pausar repinta la barra
  simPausa();simIr(d);
});
document.querySelectorAll('.sim-v').forEach(v=>v.addEventListener('click',()=>{
  SIM.vel=+v.dataset.v;SIM.ultimo=Date.now();simPintar();
}));
document.querySelectorAll('.sim-z').forEach(v=>v.addEventListener('click',()=>{
  const z=+v.dataset.z;
  simZoom(z);
  if(z){
    const tope=(baseActual&&baseActual._maxOrig)||19;
    aviso(z>tope
      ? `Zoom bloqueado en ${z}. Esta capa base llega al ${tope}: por encima se ve estirada.`
      : `Zoom bloqueado en ${z}`,z>tope?5000:2500);
  }else aviso('Zoom libre',2000);
}));
const simArr=hacerArrastrable(document.getElementById('simbar'),
  document.getElementById('sim-asa'));

/* --- Calibrar el desfase entre el rutómetro y la traza ----------------------
   Es el mismo «Desfase» que se ofrece al importar el PDF, pero disponible en
   cualquier momento con el rutómetro ya cargado. Se toca en vivo: cada cambio
   repinta el mapa, así se ve al momento si las señales caen donde tocan. Al
   cancelar se vuelve al valor que había. Se guarda con el rutómetro. */
let _calPrevio=0;
function rutomUltimoKm(){
  let m=-Infinity;for(const f of RUTOM.datos||[])if(isFinite(f.km)&&f.km>m)m=f.km;
  return isFinite(m)?m:0;
}
function calLeer(){
  const v=parseFloat((document.getElementById('rutcal-off').value||'').replace(',','.'));
  return isFinite(v)?v:0;
}
function calEscribir(v){
  document.getElementById('rutcal-off').value=(Math.round(v*10)/10).toFixed(1);
  calRefrescar();
}
function calAplicar(v){
  RUTOM.desfase=Math.round(v*10)/10;
  rutomPintar();renderRutometro();renderDerecha();
  if(perfil)dibujarPerfilChart();
}
function calRefrescar(){
  calAplicar(calLeer());                    // primero repinta: deja RUTOM.fuera al día
  const total=rutaCum[rutaCum.length-1]/1000;
  document.getElementById('rutcal-info').innerHTML=
    `La traza mide <b>${total.toFixed(2)} km</b> y el rutómetro llega al <b>km ${rutomUltimoKm().toFixed(2)}</b>.`;
  const fuera=RUTOM.fuera||0, av=document.getElementById('rutcal-aviso');
  av.textContent=fuera
    ? `${fuera} ${fuera===1?'punto se sale':'puntos se salen'} de la traza con este desfase`
    : 'Todos los puntos caen dentro de la traza';
  av.classList.toggle('mal',!!fuera);
}
/* Ventanas flotantes que se apartan arrastrándolas por su asa. Las de esta app
   se usan mirando el mapa —calibrar, simular—, así que taparlo sería justo lo
   contrario de lo que hace falta. Cada una recuerda dónde la dejaron y ninguna
   puede salirse de la pantalla. */
function hacerArrastrable(caja,asa){
  const est={pos:null};
  function encajar(x,y){
    const r=caja.getBoundingClientRect(),a=document.getElementById('app').getBoundingClientRect();
    return [Math.max(0,Math.min(x,Math.max(0,a.width-r.width))),
            Math.max(0,Math.min(y,Math.max(0,a.height-r.height)))];
  }
  est.colocar=(x,y)=>{
    const p=encajar(x,y);
    // al moverla a mano deja de mandar la colocación del CSS
    caja.style.left=p[0]+'px';caja.style.top=p[1]+'px';
    caja.style.right='auto';caja.style.bottom='auto';caja.style.transform='none';
    est.pos={x:p[0],y:p[1]};
  };
  let ox=0,oy=0,px=0,py=0,mov=false;
  asa.addEventListener('pointerdown',e=>{
    mov=true;asa.setPointerCapture(e.pointerId);caja.classList.add('moviendo');
    const r=caja.getBoundingClientRect(),a=document.getElementById('app').getBoundingClientRect();
    ox=r.left-a.left;oy=r.top-a.top;px=e.clientX;py=e.clientY;
    e.preventDefault();
  });
  asa.addEventListener('pointermove',e=>{if(mov)est.colocar(ox+e.clientX-px,oy+e.clientY-py);});
  const soltar=()=>{mov=false;caja.classList.remove('moviendo');};
  asa.addEventListener('pointerup',soltar);
  asa.addEventListener('pointercancel',soltar);
  // si cambia el tamaño de la pantalla, que no se quede fuera
  window.addEventListener('resize',()=>{
    if(est.pos&&caja.style.display!=='none')est.colocar(est.pos.x,est.pos.y);});
  return est;
}
const calArr=hacerArrastrable(document.getElementById('rutcal'),
  document.getElementById('rutcal').querySelector('h3'));
function abrirCalibrar(){
  if(!RUTOM.datos||!RUTOM.datos.length){aviso('No hay ningún rutómetro cargado',3500);return;}
  if(!rutaActivaOK()){aviso('Importa primero la traza (GPX) para poder calibrar',4500);return;}
  _calPrevio=rutomDes();
  document.getElementById('rutcal-off').value=_calPrevio.toFixed(1);
  calRefrescar();
  const caja=document.getElementById('rutcal');
  caja.style.display='block';
  if(calArr.pos)calArr.colocar(calArr.pos.x,calArr.pos.y);
  else{                                   // la primera vez, arriba y centrada
    const a=document.getElementById('app').getBoundingClientRect();
    const r=caja.getBoundingClientRect();
    calArr.colocar((a.width-r.width)/2,Math.min(64,a.height*0.08));
  }
}
function cerrarCalibrar(){document.getElementById('rutcal').style.display='none';}
document.getElementById('btn-rutom-cal').addEventListener('click',abrirCalibrar);
document.getElementById('rutcal-off').addEventListener('input',calRefrescar);
document.getElementById('rutcal-menos').addEventListener('click',()=>calEscribir(calLeer()-0.1));
document.getElementById('rutcal-mas').addEventListener('click',()=>calEscribir(calLeer()+0.1));
document.getElementById('rutcal-cero').addEventListener('click',()=>calEscribir(0));
// El final del rutómetro y el de la traza son el mismo sitio: cuadrarlos es el
// ajuste que resuelve la mayoría de los desfases.
document.getElementById('rutcal-finales').addEventListener('click',()=>
  calEscribir(rutaCum[rutaCum.length-1]/1000-rutomUltimoKm()));
// Si estás parado en un punto del rutómetro, esto lo cuadra con tu posición
document.getElementById('rutcal-aqui').addEventListener('click',()=>{
  const posD=rutomPosD();
  if(posD==null){aviso('Aún no hay posición GPS para cuadrar',3500);return;}
  let mejor=null;
  for(const f of RUTOM.datos){
    const d=Math.abs(rutomKmT(f)*1000-posD);
    if(!mejor||d<mejor.d)mejor={f,d};
  }
  if(!mejor)return;
  calEscribir(posD/1000-mejor.f.km);
  aviso(`Cuadrado con «${mejor.f.texto||'km '+mejor.f.km.toFixed(1)}»`,4000);
});
document.getElementById('rutcal-ok').addEventListener('click',()=>{
  cerrarCalibrar();rutomReguardar();refrescarItin();
  const d=rutomDes();
  aviso(d?`Desfase aplicado: ${d>0?'+':''}${d.toFixed(1)} km`:'Rutómetro sin desfase',3500);
});
document.getElementById('rutcal-cancel').addEventListener('click',()=>{
  calAplicar(_calPrevio);cerrarCalibrar();
});
// Sin fondo que cerrar: ahora se sale por Aplicar o Cancelar, y con Escape
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  if(document.getElementById('rutcal').style.display!=='none')
    document.getElementById('rutcal-cancel').click();
});

// Columna derecha: símbolo + punto km + descripción del itinerario.
// Se construye una sola vez; en cada fix de GPS solo se refrescan las distancias,
// para no reiniciar el scroll de la lista mientras se consulta.
// Distancia recorrida sobre la traza, o null si aún no hay posición
function rutomPosD(){return (miPos&&rutaActivaOK())?rutaCum[idxProgreso(miPos)]:null;}

/* Itinerario unificado: filas del rutómetro + puntos añadidos a mano, todos
   proyectados sobre la ruta y ordenados por punto kilométrico creciente. */
function puntosItinerario(){
  const out=[];
  // km = el que trae el rutómetro (el del papel); kmT = el mismo sobre la traza
  if(RUTOM.datos)for(const f of RUTOM.datos)
    out.push({km:f.km,kmT:rutomKmT(f),texto:f.texto,iconos:f.iconos,ll:f.ll,tipo:'rutom',clave:'r'+f.fila});
  if(rutaActivaOK())for(const id in capas){
    const c=capas[id];if(!c.visible)continue;
    for(const it of c.items){
      if(!it.center||!it.type||!it.type.includes('Point'))continue;
      const pr=(it.feature&&it.feature.properties)||{};
      const ic=pr.icono||pr.icon;
      const url=(typeof esImg==='function'&&esImg(ic)&&IMG_BY_ID[ic])?IMG_BY_ID[ic].url:null;
      const k=nearestIdx(it.center);
      const km=rutaCum[k]/1000;   // los puntos a mano ya se miden sobre la traza
      out.push({km,kmT:km,texto:pr.name||'Punto',iconos:url?[url]:[],
        ll:it.center,tipo:'manual',clave:'m'+id+'_'+(pr.name||'')+'_'+k});
    }
  }
  out.sort((a,b)=>a.kmT-b.kmT);
  return out;
}
// Orden tipo "elementos cercanos": primero lo que queda por delante, de más
// cercano a más lejano; lo ya pasado va al final, de más reciente a más antiguo.
let ITIN=[];
function rutomOrden(){
  const posD=rutomPosD();
  let arr=puntosItinerario();            // ya viene en PK creciente
  if(posD==null)return arr;
  // siguiendo la ruta, lo que queda atrás se va: solo importa lo de delante
  if(segActivo())return arr.filter(p=>p.kmT*1000-posD>=-50);
  // lo pendiente primero (sigue siendo PK creciente); lo ya pasado, al final
  arr.sort((a,b)=>{
    const ra=a.kmT*1000-posD, rb=b.kmT*1000-posD;
    const aa=ra>=-50,bb=rb>=-50;
    if(aa!==bb)return aa?-1:1;
    return aa?(ra-rb):(rb-ra);
  });
  return arr;
}
// Siguiente punto que me encontraré avanzando por la ruta
function proximoPunto(){
  const posD=rutomPosD();if(posD==null)return null;
  let mejor=null;
  for(const p of puntosItinerario()){
    const rest=p.kmT*1000-posD;
    if(rest<-50)continue;
    if(!mejor||rest<mejor.rest)mejor={p,rest};
  }
  return mejor;
}
function renderRutometro(){
  const tit=document.getElementById('rutom-tit'),cont=document.getElementById('rutom-lista');
  const orden=rutomOrden();
  const del=document.getElementById('btn-rutom-del');
  const gu=document.getElementById('btn-guardar-rutom');
  if(gu)gu.textContent=RUTOM.fijado?'🔓 Desbloquear el rutómetro fijado':'🔒 Guardar y fijar el rutómetro';
  const hud=document.getElementById('hud');
  if(!orden.length){tit.style.display='none';cont.innerHTML='';RUTOM.sig='';ITIN=[];rutomFocoQuitar();hud.classList.remove('con-rutom');dibujarMiniPerfil();refrescarItin();return;}
  tit.style.display='flex';
  hud.classList.add('con-rutom');
  refrescarItin();
  del.style.display=RUTOM.datos?'':'none';   // el botón quita el Excel, no los puntos a mano
  const cal=document.getElementById('btn-rutom-cal');
  if(cal){                                   // el desfase puesto se ve en el propio botón
    cal.style.display=RUTOM.datos?'':'none';
    const d=rutomDes();
    cal.textContent=d?`⚖️ ${d>0?'+':''}${d.toFixed(1)}`:'⚖️';
    cal.classList.toggle('on',!!d);
    cal.title=d
      ? `Rutómetro desplazado ${d>0?'+':''}${d.toFixed(1)} km sobre la traza: pulsa para recalibrar`
      : 'Calibrar el desfase entre el rutómetro y la traza';
  }
  const fij=document.getElementById('btn-rutom-fijar');
  if(fij){
    fij.style.display=RUTOM.datos?'':'none';
    fij.textContent=RUTOM.fijado?'🔒 Fijado':'🔓 Fijar';
    fij.classList.toggle('on',!!RUTOM.fijado);
    fij.title=RUTOM.fijado
      ? 'Rutómetro guardado y fijado: pulsa para desbloquearlo'
      : 'Guardar el rutómetro en este dispositivo y fijarlo';
  }
  cont.innerHTML='';
  RUTOM.sig=orden.map(o=>o.clave).join(',');
  ITIN=orden;
  for(const f of orden){
    const row=document.createElement('div');row.className='rutom-row';
    const imgs=f.iconos.length
      ? f.iconos.map(s=>`<img src="${s}" alt="">`).join('')
      : '<span class="rutom-sinicono">•</span>';
    row.innerHTML=`<div class="rutom-ic">${imgs}</div>
      <div class="rutom-tx"><div class="rutom-km">Km ${f.km.toFixed(1)}${f.tipo==='manual'?' · propio':''}</div>
      <div class="rutom-desc">${(f.texto||'—').replace(/</g,'&lt;')}</div></div>
      <span class="rutom-rest"></span>`;
    // pinchar la casilla marca su punto en el mapa; volver a pincharla lo apaga
    row.addEventListener('click',()=>{
      if(RUTOM.foco===f.clave){rutomFocoQuitar();return;}
      rutomFocoPoner(f);
    });
    f._row=row;cont.appendChild(row);
  }
  // el punto en foco sobrevive al repintado; si su casilla ya no está, se apaga.
  // Se recoloca por si la lista se rehace tras recalibrar y el punto se ha movido
  if(RUTOM.foco){
    const f=orden.find(o=>o.clave===RUTOM.foco);
    const ll=f?rutomFocoLL(f):null;
    if(ll){f._row.classList.add('sel');if(rutomFocoMk)rutomFocoMk.setLatLng(ll);}
    else rutomFocoQuitar();
  }
  pintarDistancias();dibujarMiniPerfil();
}
// Solo refresca los números; si cambia el orden, reconstruye la lista entera
function actualizarRutometro(){
  pintarBotonStart();     // el botón refleja si el seguimiento ya está haciendo efecto
  const sig=rutomOrden().map(o=>o.clave).join(',');
  // al dejar atrás un punto cambia la lista: en seguimiento hay que rehacer
  // también las señales del mapa, que es donde ese punto tiene que desaparecer
  // ojo: con el seguimiento puesto hay que repintar en los dos sentidos, también
  // al salirse de la traza, o el mapa se quedaría con menos señales que la lista
  if(sig!==RUTOM.sig){renderRutometro();if(siguiendoRuta)rutomPintar();return;}
  pintarDistancias();dibujarMiniPerfil();
}
function pintarDistancias(){
  const posD=rutomPosD();
  const seg=segActivo();
  for(const f of ITIN){
    const row=f._row;if(!row)continue;
    const sp=row.querySelector('.rutom-rest');
    const rest=posD!=null?(f.kmT*1000-posD):null;
    const pasado=rest!=null&&rest<-50;
    row.classList.toggle('pasado',pasado);
    sp.classList.toggle('apagado',rest==null);
    // siguiendo la ruta, el punto que está encima avisa parpadeando en amarillo
    const avisa=seg&&!pasado&&rest!=null&&rest<AVISO_M;
    row.classList.toggle('aviso200',avisa);
    // resalte por inminencia, como en el rutómetro de VeloViewer
    const km=rest!=null?Math.abs(rest)/1000:null;
    row.classList.toggle('prox1',!avisa&&!pasado&&km!=null&&km<1);
    row.classList.toggle('prox3',!avisa&&!pasado&&km!=null&&km>=1&&km<3);
    if(rest==null){sp.innerHTML=f.km.toFixed(1)+'<small>km</small>';continue;}
    // por debajo de 1 km interesa el detalle en metros
    sp.innerHTML=(pasado?'<small>−</small>':'')
      +(km<1?Math.round(km*1000)+'<small>m</small>':km.toFixed(1)+'<small>km</small>');
  }
}

async function importarRutometro(file){
  if(rutomBloqueado('importar otro'))return;
  aviso('Leyendo rutómetro…',2500);
  const filas=await parsearRutometro(file);
  rutomOlvidar();   // el guardado anterior ya no vale: manda el nuevo
  RUTOM.datos=filas;RUTOM.nombre=file.name.replace(/\.xlsx$/i,'');RUTOM.origen='xlsx';RUTOM.desfase=0;
  cerrarPreguntaRutom();
  rutomPintar();renderRutometro();renderDerecha();
  if(perfil)dibujarPerfilChart();
  const conIcono=filas.filter(f=>f.iconos.length).length;
  aviso(`Rutómetro "${RUTOM.nombre}": ${filas.length} puntos (${conIcono} con símbolo)`
    +(RUTOM.fuera?` · ${RUTOM.fuera} fuera de la traza`:''),6000);
}
document.getElementById('btn-rutom-del').addEventListener('click',rutomBorrar);

/* ===================== PUNTOS KILOMÉTRICOS DE LA TRAZA =====================
   Marcas propias sobre el GPX, independientes del rutómetro: el kilómetro
   recorrido (verde, creciente) y el que falta hasta meta (rojo, decreciente).
   Se puede ver uno, otro o los dos. El intervalo se elige según lo larga que
   sea la etapa para no llenar el mapa de chapas. */
const PKM={modo:'no',capa:null,paso:0};   // paso 0 = automático
const PK_MODOS=['no','asc','desc','ambos'];
const PK_TEXTO={no:'ocultos',asc:'recorridos',desc:'los que faltan',ambos:'ambos sentidos'};
function pkPasoAuto(){
  const t=(rutaCum.length?rutaCum[rutaCum.length-1]:0)/1000;
  return t>250?10:t>120?5:t>50?2:1;
}
function pkPaso(){return PKM.paso||pkPasoAuto();}
function pkIcono(rec,falta,dec){
  const n=v=>dec?v.toFixed(1):String(Math.round(v));
  let html,an=30,al=18;
  if(PKM.modo==='asc')html=`<span>${n(rec)}</span>`;
  else if(PKM.modo==='desc')html=`<span class="pk-desc">${n(falta)}</span>`;
  else{html=`<span>${n(rec)}</span><i class="pk-sep"></i><span class="pk-desc">${n(falta)}</span>`;al=30;}
  if(dec)an=38;
  return L.divIcon({className:'',iconSize:[an,al],iconAnchor:[an/2,al/2],popupAnchor:[0,-al/2],
    html:`<div class="pk-chapa" style="width:${an}px">${html}</div>`});
}
function pkPintar(){
  if(PKM.capa){map.removeLayer(PKM.capa);PKM.capa=null;}
  if(PKM.modo==='no'||!rutaActivaOK())return;
  const total=rutaCum[rutaCum.length-1]/1000;
  if(!isFinite(total)||total<=0)return;
  const paso=pkPaso();
  PKM.capa=L.layerGroup().addTo(map);
  const poner=(km,dec)=>{
    const ll=puntoEnPK(Math.min(km*1000,rutaCum[rutaCum.length-1]));
    if(!ll)return;
    L.marker(ll,{icon:pkIcono(km,total-km,dec),zIndexOffset:300,interactive:true})
      .bindPopup(`<b>Km ${km.toFixed(1)}</b><br>faltan ${(total-km).toFixed(1)} km de ${total.toFixed(1)}`)
      .addTo(PKM.capa);
  };
  let ultimo=0;
  for(let km=paso;km<total-0.05;km+=paso){poner(km,false);ultimo=km;}
  // la meta siempre se marca, aunque no caiga en un múltiplo del intervalo
  if(total-ultimo>paso*0.2)poner(total,true);
}
function pkGuardarModo(){idbPut('meta',{modo:PKM.modo,paso:PKM.paso},'pk').catch(()=>{});}
function pkAplicarModo(m,avisar){
  PKM.modo=PK_MODOS.indexOf(m)>=0?m:'no';
  const b=document.getElementById('btn-pk');
  if(b)b.textContent='🔢 Puntos kilométricos: '+PK_TEXTO[PKM.modo];
  pkPintar();
  if(avisar)aviso(PKM.modo==='no'
    ? 'Puntos kilométricos ocultos'
    : `Puntos kilométricos ${PK_TEXTO[PKM.modo]} · cada ${pkPaso()} km`,4000);
}
document.getElementById('btn-pk').addEventListener('click',()=>{
  if(!rutaActivaOK()){aviso('Importa antes el track (GPX) de la etapa',4000);return;}
  pkAplicarModo(PK_MODOS[(PK_MODOS.indexOf(PKM.modo)+1)%PK_MODOS.length],true);
  pkGuardarModo();
});
async function pkRestaurar(){
  try{const g=await idbGet('meta','pk');if(g){PKM.paso=g.paso||0;pkAplicarModo(g.modo,false);}}
  catch(e){}
}

/* ===================== GUARDAR EL RUTÓMETRO CALIBRADO =====================
   Cuadrar el rutómetro con la traza cuesta un rato y se hace una sola vez por
   etapa, así que no tiene sentido repetirlo cada vez que se abre la aplicación
   ni arriesgarse a descuadrarlo sin querer el día de la prueba.
   Al guardar, el rutómetro entero (filas, iconos, puntos kilométricos y la
   capa del track a la que pertenece) queda en IndexedDB y se marca como fijado:
   mientras lo esté, ni se retoca, ni se borra, ni se sustituye por otro sin
   desbloquearlo antes. Al arrancar vuelve solo, con su track. */
function rutomSerializar(){
  if(!RUTOM.datos||!RUTOM.datos.length)return null;
  return {v:1,
    nombre:RUTOM.nombre,origen:RUTOM.origen,
    fijado:!!RUTOM.fijado,
    desfase:rutomDes(),
    capaId:(currentRoute&&currentRoute.capaId)||RUTOM.capaId||'',
    capaNombre:(currentRoute&&currentRoute.nombre)||'',
    fecha:Date.now(),
    // sin f.ll: las coordenadas se recalculan al situarlo sobre la traza
    filas:RUTOM.datos.map((f,i)=>({fila:f.fila||i+1,km:f.km,
      texto:f.texto||'',iconos:(f.iconos||[]).slice(),parp:(f.parp||[]).slice(),
      maniobra:!!f.maniobra,nMan:f.nMan||0,nAvi:f.nAvi||0}))};
}
async function rutomGuardar(fijar){
  if(!RUTOM.datos||!RUTOM.datos.length){aviso('No hay ningún rutómetro que guardar',3500);return false;}
  if(fijar!==undefined)RUTOM.fijado=!!fijar;
  const reg=rutomSerializar();
  if(!reg)return false;
  try{await idbPut('meta',reg,'rutometro');}
  catch(e){aviso('No se ha podido guardar el rutómetro en este dispositivo',4500);return false;}
  RUTOM.guardado=true;RUTOM.capaId=reg.capaId;
  renderRutometro();
  return true;
}
// Si ya hay copia guardada, los retoques posteriores se guardan solos
function rutomReguardar(){if(RUTOM.guardado&&RUTOM.datos&&RUTOM.datos.length)rutomGuardar();}
function rutomOlvidar(){
  RUTOM.guardado=false;RUTOM.fijado=false;RUTOM.capaId='';
  idbDel('meta','rutometro').catch(()=>{});
}
// Candado: mismo aviso para todo lo que tocaría un rutómetro fijado
function rutomBloqueado(que){
  if(!RUTOM.fijado)return false;
  aviso(`El rutómetro "${RUTOM.nombre}" está fijado. Pulsa 🔒 en la cabecera del itinerario para desbloquearlo y ${que}.`,6000);
  return true;
}
function rutomDesfijar(){
  RUTOM.fijado=false;
  if(RUTOM.guardado)rutomGuardar(false);else renderRutometro();
  aviso('Rutómetro desbloqueado: ya puedes cambiarlo o quitarlo',4500);
}
function rutomFijarPulsado(){
  if(!RUTOM.datos||!RUTOM.datos.length){aviso('No hay ningún rutómetro cargado que guardar',4000);return;}
  if(RUTOM.fijado){
    if(confirm('¿Desbloquear el rutómetro para poder cambiarlo o quitarlo?'))rutomDesfijar();
    return;
  }
  rutomGuardar(true).then(ok=>{
    if(!ok)return;
    aviso(`Rutómetro "${RUTOM.nombre}" guardado y fijado 🔒`
      +' · se restaura solo al abrir la aplicación',6000);
  });
}
document.getElementById('btn-rutom-fijar').addEventListener('click',rutomFijarPulsado);
document.getElementById('btn-guardar-rutom').addEventListener('click',()=>{
  cerrarPanel();
  rutomFijarPulsado();
});
/* Vuelta atrás al arrancar: primero el track de la etapa (sin él no hay dónde
   situar los puntos) y después el rutómetro con sus puntos kilométricos. */
async function rutomRestaurar(){
  if(RUTOM.datos&&RUTOM.datos.length)return false;
  let reg=null;
  try{reg=await idbGet('meta','rutometro');}catch(e){return false;}
  if(!reg||!reg.filas||!reg.filas.length)return false;
  RUTOM.datos=reg.filas.map((f,i)=>({fila:f.fila||i+1,km:f.km,
    texto:f.texto||'',
    iconos:f.iconos||[],parp:f.parp||[],maniobra:!!f.maniobra,
    nMan:f.nMan||0,nAvi:f.nAvi||0}));
  RUTOM.nombre=reg.nombre||'';RUTOM.origen=reg.origen||'';
  RUTOM.desfase=isFinite(+reg.desfase)?+reg.desfase:0;
  RUTOM.fijado=!!reg.fijado;RUTOM.guardado=true;RUTOM.capaId=reg.capaId||'';
  if(reg.capaId&&capas[reg.capaId]&&!rutaActivaOK()){
    const ctr=map.getCenter(),z=map.getZoom();
    verComoRuta(reg.capaId);
    map.setView(ctr,z);            // verComoRuta encuadra; manda la vista guardada
  }
  rutomPintar();renderRutometro();renderDerecha();
  if(perfil)dibujarPerfilChart();
  aviso(`Rutómetro "${RUTOM.nombre}" restaurado: ${RUTOM.datos.length} puntos`
    +(RUTOM.fijado?' · fijado 🔒':''),6000);
  return true;
}

/* ===================== RUTÓMETRO EN PDF (.pdf) =====================
   La mayoría de los rutómetros que se reparten en las pruebas van en PDF, así que
   se leen aquí sin añadir ninguna librería: un PDF es una colección de objetos y
   sus flujos van comprimidos en deflate, que el navegador ya sabe inflar con
   DecompressionStream (lo mismo que se hace con el .xlsx unas líneas más arriba).

   El proceso es: sacar el texto con su posición en la página → agrupar en líneas
   (y en columnas, que muchos rutómetros van a dos por hoja) → reconocer en cada
   línea el punto kilométrico y la descripción. Como ningún PDF se maqueta igual,
   lo detectado no entra directo: se enseña en una ventana para revisarlo. */

// Bytes → cadena latin-1, que es como se recorren las estructuras del PDF
function pdfLat1(u8){let s='';const CH=0x8000;
  for(let i=0;i<u8.length;i+=CH)s+=String.fromCharCode.apply(null,u8.subarray(i,i+CH));
  return s;}

async function pdfInflar(u8){
  // los flujos suelen llevar cabecera zlib, pero algún generador la omite
  for(const fmt of ['deflate','deflate-raw']){
    try{
      const ds=new DecompressionStream(fmt);
      const ab=await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer();
      return new Uint8Array(ab);
    }catch(e){}
  }
  return null;
}

/* --- Lectura de objetos PDF -------------------------------------------------
   Los nombres se guardan como '/Page', las cadenas como {s:'texto'} y las
   referencias como {r:12}, para no confundirlos entre sí. */
const PDF_ESP=' \t\r\n\f\0';
function pdfSalta(s,i){
  for(;;){
    while(i<s.length&&PDF_ESP.indexOf(s[i])>=0)i++;
    if(s[i]==='%'){while(i<s.length&&s[i]!=='\n'&&s[i]!=='\r')i++;continue;}
    return i;
  }
}
function pdfNombre(s,i){
  i++;let o='';
  while(i<s.length&&'()<>[]{}/%'.indexOf(s[i])<0&&PDF_ESP.indexOf(s[i])<0){
    if(s[i]==='#'){o+=String.fromCharCode(parseInt(s.substr(i+1,2),16)||0);i+=3;}
    else o+=s[i++];
  }
  return ['/'+o,i];
}
function pdfCadena(s,i){
  let n=1,o='';i++;
  while(i<s.length&&n>0){
    const c=s[i];
    if(c==='\\'){
      const d=s[i+1];i+=2;
      if(d==='n')o+='\n';else if(d==='r')o+='\r';else if(d==='t')o+='\t';
      else if(d==='b')o+='\b';else if(d==='f')o+='\f';
      else if(d>='0'&&d<='7'){let oc=d;while(oc.length<3&&s[i]>='0'&&s[i]<='7')oc+=s[i++];o+=String.fromCharCode(parseInt(oc,8)&255);}
      else if(d==='\n'){}
      else if(d==='\r'){if(s[i]==='\n')i++;}
      else if(d!==undefined)o+=d;
      continue;
    }
    if(c==='(')n++;
    else if(c===')'){n--;if(!n){i++;break;}}
    o+=c;i++;
  }
  return [{s:o},i];
}
function pdfHex(s,i){
  i++;let h='';
  while(i<s.length&&s[i]!=='>'){if(/[0-9a-fA-F]/.test(s[i]))h+=s[i];i++;}
  i++;
  if(h.length%2)h+='0';
  let o='';for(let k=0;k<h.length;k+=2)o+=String.fromCharCode(parseInt(h.substr(k,2),16));
  return [{s:o},i];
}
function pdfValor(s,i,prof){
  prof=prof||0;
  i=pdfSalta(s,i);
  if(i>=s.length||prof>40)return [null,i+1];
  const c=s[i];
  if(c==='<'&&s[i+1]==='<'){
    const d={};i+=2;
    for(;;){
      i=pdfSalta(s,i);
      if(i>=s.length)return [d,i];
      if(s[i]==='>'&&s[i+1]==='>')return [d,i+2];
      if(s[i]!=='/'){const r=pdfValor(s,i,prof+1);i=r[1]>i?r[1]:i+1;continue;}
      const k=pdfNombre(s,i);i=k[1];
      const v=pdfValor(s,i,prof+1);d[k[0].slice(1)]=v[0];i=v[1]>i?v[1]:i+1;
    }
  }
  if(c==='<')return pdfHex(s,i);
  if(c==='('){return pdfCadena(s,i);}
  if(c==='['){
    const a=[];i++;
    for(;;){
      i=pdfSalta(s,i);
      if(i>=s.length)return [a,i];
      if(s[i]===']')return [a,i+1];
      const v=pdfValor(s,i,prof+1);
      if(v[1]<=i)return [a,i+1];
      a.push(v[0]);i=v[1];
    }
  }
  if(c==='/')return pdfNombre(s,i);
  if(s.startsWith('true',i))return [true,i+4];
  if(s.startsWith('false',i))return [false,i+5];
  if(s.startsWith('null',i))return [null,i+4];
  const cab=s.slice(i,i+48);
  const ref=/^(\d+)\s+(\d+)\s+R(?![A-Za-z0-9])/.exec(cab);
  if(ref)return [{r:+ref[1]},i+ref[0].length];
  const num=/^[+-]?(\d+\.?\d*|\.\d+)/.exec(cab);
  if(num)return [parseFloat(num[0]),i+num[0].length];
  return [null,i+1];
}

// Filtro de predicción PNG (lo usan sobre todo los flujos de objetos)
function pdfPredictor(data,cols,colores,bits){
  const bpp=Math.max(1,Math.ceil(colores*bits/8)),fila=Math.ceil(cols*colores*bits/8);
  const filas=Math.floor(data.length/(fila+1));
  const out=new Uint8Array(filas*fila);
  let prev=new Uint8Array(fila),o=0;
  for(let f=0;f<filas;f++){
    const p=f*(fila+1),ft=data[p],cur=data.subarray(p+1,p+1+fila),dec=new Uint8Array(fila);
    for(let i=0;i<fila;i++){
      const a=i>=bpp?dec[i-bpp]:0,b=prev[i],cc=i>=bpp?prev[i-bpp]:0,x=cur[i];
      let v;
      if(ft===1)v=x+a;else if(ft===2)v=x+b;else if(ft===3)v=x+((a+b)>>1);
      else if(ft===4){const pa=Math.abs(b-cc),pb=Math.abs(a-cc),pc=Math.abs(a+b-2*cc);
        v=x+(pa<=pb&&pa<=pc?a:(pb<=pc?b:cc));}
      else v=x;
      dec[i]=v&255;
    }
    out.set(dec,o);o+=fila;prev=dec;
  }
  return out;
}
function pdfHexDecode(u8){
  const t=pdfLat1(u8).replace(/[^0-9A-Fa-f>]/g,'');const h=t.split('>')[0];
  const n=h.length-(h.length%2),out=new Uint8Array(n/2);
  for(let i=0;i<n;i+=2)out[i/2]=parseInt(h.substr(i,2),16);
  return out;
}
function pdf85Decode(u8){
  const t=pdfLat1(u8).replace(/\s/g,'').replace(/^<~/,'').split('~>')[0];
  const out=[];let tup=0,n=0;
  for(const ch of t){
    if(ch==='z'&&n===0){out.push(0,0,0,0);continue;}
    const v=ch.charCodeAt(0)-33;if(v<0||v>84)continue;
    tup=tup*85+v;n++;
    if(n===5){out.push((tup>>>24)&255,(tup>>>16)&255,(tup>>>8)&255,tup&255);tup=0;n=0;}
  }
  if(n>1){for(let i=n;i<5;i++)tup=tup*85+84;
    const b=[(tup>>>24)&255,(tup>>>16)&255,(tup>>>8)&255,tup&255];
    for(let i=0;i<n-1;i++)out.push(b[i]);}
  return new Uint8Array(out);
}

function pdfAbrir(u8){
  const s=pdfLat1(u8);
  const sueltos={},comp={},cache={};
  // Se localizan los objetos recorriendo el archivo, sin depender de la tabla
  // xref: así se leen igual los PDF con actualizaciones incrementales o con la
  // tabla estropeada. Si un número se repite, vale el último (el más reciente).
  const re=/(?:^|[^0-9])(\d{1,9})\s+(\d{1,5})\s+obj\b/g;
  let m;while((m=re.exec(s)))sueltos[+m[1]]=re.lastIndex;
  const doc={s,u8,
    async obj(n){
      if(cache[n]!==undefined)return cache[n];
      cache[n]=null;
      if(sueltos[n]!==undefined){
        const [v,fin]=pdfValor(s,sueltos[n]);
        let val=v;
        const j=pdfSalta(s,fin);
        if(s.startsWith('stream',j)&&v&&typeof v==='object'&&!Array.isArray(v)){
          let k=j+6;if(s[k]==='\r')k++;if(s[k]==='\n')k++;
          let len=await doc.val(v.Length);
          let fin2=(typeof len==='number'&&len>=0&&k+len<=s.length)?k+len:-1;
          if(fin2<0||!/^\s*endstream/.test(s.substr(fin2,12))){
            const e2=s.indexOf('endstream',k);
            fin2=e2<0?s.length:e2;
            while(fin2>k&&(s[fin2-1]==='\n'||s[fin2-1]==='\r'))fin2--;
          }
          val={dict:v,raw:u8.subarray(k,fin2)};
        }
        cache[n]=val;return val;
      }
      const c=comp[n];
      if(c){cache[n]=pdfValor(c.txt,c.ini)[0];return cache[n];}
      return null;
    },
    async val(x){return (x&&typeof x==='object'&&x.r!==undefined)?await doc.obj(x.r):x;},
    // Muchos PDF modernos guardan páginas y fuentes dentro de flujos de objetos
    async expandir(){
      for(const n in sueltos){
        if(s.substr(sueltos[n],400).indexOf('/ObjStm')<0)continue;
        const o=await doc.obj(+n);if(!o||!o.raw)continue;
        const data=await pdfDatos(doc,o);if(!data)continue;
        const txt=pdfLat1(data);
        const N=await doc.val(o.dict.N)||0,first=await doc.val(o.dict.First)||0;
        const cab=txt.slice(0,first).trim().split(/\s+/).map(Number);
        for(let i=0;i<N;i++){
          const num=cab[2*i],off=cab[2*i+1];
          if(!isFinite(num)||!isFinite(off)||sueltos[num]!==undefined)continue;
          comp[num]={txt,ini:first+off};
        }
      }
    },
    async raiz(){
      let ref=null,mm,rr=/\/Root\s+(\d+)\s+(\d+)\s+R/g;
      while((mm=rr.exec(s)))ref=+mm[1];
      if(ref!=null){const o=await doc.obj(ref);const d=o&&o.dict?o.dict:o;if(d&&d.Pages)return d;}
      for(const n in sueltos){
        if(s.substr(sueltos[n],200).indexOf('/Catalog')<0)continue;
        const o=await doc.obj(+n);const d=o&&o.dict?o.dict:o;
        if(d&&d.Pages)return d;
      }
      return null;
    }};
  return doc;
}

async function pdfDatos(doc,o){
  if(!o||!o.raw)return null;
  let data=o.raw;
  let filtros=await doc.val(o.dict.Filter);
  if(filtros==null)return data;
  if(!Array.isArray(filtros))filtros=[filtros];
  let parms=await doc.val(o.dict.DecodeParms!==undefined?o.dict.DecodeParms:o.dict.DP);
  if(!Array.isArray(parms))parms=[parms];
  for(let i=0;i<filtros.length;i++){
    const f=filtros[i],p=await doc.val(parms[i])||null;
    if(f==='/FlateDecode'||f==='/Fl'){data=await pdfInflar(data);if(!data)return null;}
    else if(f==='/ASCIIHexDecode'||f==='/AHx')data=pdfHexDecode(data);
    else if(f==='/ASCII85Decode'||f==='/A85')data=pdf85Decode(data);
    else return null;                      // imágenes y LZW: aquí no interesan
    if(p&&p.Predictor){
      const pr=await doc.val(p.Predictor);
      if(pr>=10)data=pdfPredictor(data,await doc.val(p.Columns)||1,
        await doc.val(p.Colors)||1,await doc.val(p.BitsPerComponent)||8);
    }
  }
  return data;
}

async function pdfPaginas(doc){
  const raiz=await doc.raiz();
  const out=[],vistos=new Set();
  async function visitar(ref,her,prof){
    if(prof>60||out.length>200)return;
    if(ref&&ref.r!==undefined){if(vistos.has(ref.r))return;vistos.add(ref.r);}
    const o=await doc.val(ref);const d=o&&o.dict?o.dict:o;
    if(!d||typeof d!=='object'||Array.isArray(d))return;
    const her2={Resources:d.Resources!==undefined?d.Resources:her.Resources,
                MediaBox:d.MediaBox!==undefined?d.MediaBox:her.MediaBox};
    const kids=await doc.val(d.Kids);
    if(Array.isArray(kids)&&d.Type!=='/Page'){
      for(const k of kids)await visitar(k,her2,prof+1);
      return;
    }
    if(d.Type==='/Page'||d.Contents!==undefined)
      out.push({dict:d,Resources:her2.Resources,MediaBox:her2.MediaBox});
  }
  if(raiz)await visitar(raiz.Pages,{},0);
  if(!out.length){                          // sin catálogo utilizable: a pelo
    const re=/(?:^|[^0-9])(\d{1,9})\s+(\d{1,5})\s+obj\b/g;let m;
    while((m=re.exec(doc.s))){
      if(doc.s.substr(re.lastIndex,300).indexOf('/Page')<0)continue;
      const o=await doc.obj(+m[1]);const d=o&&o.dict?o.dict:o;
      if(d&&d.Type==='/Page')out.push({dict:d,Resources:d.Resources,MediaBox:d.MediaBox});
    }
  }
  return out;
}

/* --- Fuentes: código de carácter → texto legible --------------------------- */
const PDF_GLIFOS={space:' ',exclam:'!',quotedbl:'"',numbersign:'#',percent:'%',ampersand:'&',
  quotesingle:"'",parenleft:'(',parenright:')',asterisk:'*',plus:'+',comma:',',hyphen:'-',
  period:'.',slash:'/',colon:':',semicolon:';',less:'<',equal:'=',greater:'>',question:'?',
  at:'@',bracketleft:'[',backslash:'\\',bracketright:']',underscore:'_',bar:'|',
  zero:'0',one:'1',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',nine:'9',
  degree:'°',ordmasculine:'º',ordfeminine:'ª',questiondown:'¿',exclamdown:'¡',bullet:'•',
  endash:'–',emdash:'—',quoteright:'’',quoteleft:'‘',quotedblleft:'“',quotedblright:'”',
  ellipsis:'…',aacute:'á',eacute:'é',iacute:'í',oacute:'ó',uacute:'ú',udieresis:'ü',ntilde:'ñ',
  Aacute:'Á',Eacute:'É',Iacute:'Í',Oacute:'Ó',Uacute:'Ú',Udieresis:'Ü',Ntilde:'Ñ',ccedilla:'ç'};
const PDF_WIN={0x80:0x20AC,0x82:0x201A,0x83:0x0192,0x84:0x201E,0x85:0x2026,0x86:0x2020,
  0x87:0x2021,0x88:0x02C6,0x89:0x2030,0x8A:0x0160,0x8B:0x2039,0x8C:0x0152,0x8E:0x017D,
  0x91:0x2018,0x92:0x2019,0x93:0x201C,0x94:0x201D,0x95:0x2022,0x96:0x2013,0x97:0x2014,
  0x98:0x02DC,0x99:0x2122,0x9A:0x0161,0x9B:0x203A,0x9C:0x0153,0x9E:0x017E,0x9F:0x0178};
function pdfGlifo(g){
  if(!g)return '';
  const n=String(g).replace(/^\//,'');
  if(PDF_GLIFOS[n])return PDF_GLIFOS[n];
  let m=/^uni([0-9A-Fa-f]{4})/.exec(n);if(m)return String.fromCharCode(parseInt(m[1],16));
  m=/^u([0-9A-Fa-f]{4,6})$/.exec(n);if(m)return String.fromCodePoint(parseInt(m[1],16));
  return n.length===1?n:'';
}
function pdfHexUni(h){
  let o='';for(let i=0;i+4<=h.length;i+=4)o+=String.fromCharCode(parseInt(h.substr(i,4),16));
  return o||String.fromCharCode(parseInt(h,16)||0);
}
function pdfCMap(t){
  const m={};let x;
  let re=/beginbfchar([\s\S]*?)endbfchar/g;
  while((x=re.exec(t))){
    const pares=x[1].match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g)||[];
    for(const p of pares){
      const q=/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/.exec(p);
      m[parseInt(q[1],16)]=q[2]?pdfHexUni(q[2]):'';
    }
  }
  re=/beginbfrange([\s\S]*?)endbfrange/g;
  while((x=re.exec(t))){
    const rr=/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(\[[\s\S]*?\]|<[0-9A-Fa-f]*>)/g;let y;
    while((y=rr.exec(x[1]))){
      const a=parseInt(y[1],16),b=parseInt(y[2],16);
      if(b-a>20000)continue;
      if(y[3][0]==='['){
        const lista=y[3].match(/<([0-9A-Fa-f]*)>/g)||[];
        for(let i=0;i<lista.length&&a+i<=b;i++)m[a+i]=pdfHexUni(lista[i].slice(1,-1));
      }else{
        const base=y[3].slice(1,-1),u=pdfHexUni(base);
        for(let c=a;c<=b;c++){
          const d=c-a;
          m[c]=u.length>1?u.slice(0,-1)+String.fromCharCode(u.charCodeAt(u.length-1)+d)
                         :String.fromCharCode((u.charCodeAt(0)||0)+d);
        }
      }
    }
  }
  const cs=/begincodespacerange([\s\S]*?)endcodespacerange/.exec(t);
  let dos=false;
  if(cs){const h=/<([0-9A-Fa-f]+)>/.exec(cs[1]);if(h&&h[1].length>=4)dos=true;}
  return {m,dos};
}
async function pdfFuentes(doc,res){
  const map={};
  const r=await doc.val(res);if(!r||typeof r!=='object')return map;
  const fd=await doc.val(r.Font);if(!fd||typeof fd!=='object')return map;
  for(const k in fd){
    const o=await doc.val(fd[k]);const d=o&&o.dict?o.dict:o;
    if(!d||typeof d!=='object')continue;
    // Los códigos ocupan dos bytes solo en las fuentes compuestas (Type0, que en
    // la práctica van con Identity-H). El rango del ToUnicode no sirve para
    // decidirlo: casi todos declaran <0000><FFFF> aunque la fuente sea de 1 byte.
    const info={dos:d.Subtype==='/Type0',uni:null,dif:null};
    if(d.ToUnicode!==undefined){
      const st=await doc.val(d.ToUnicode);
      const data=await pdfDatos(doc,st);
      if(data)info.uni=pdfCMap(pdfLat1(data));
    }
    const enc=await doc.val(d.Encoding);
    if(enc&&typeof enc==='object'&&!Array.isArray(enc)&&enc.Differences!==undefined){
      const dif=await doc.val(enc.Differences);
      if(Array.isArray(dif)){info.dif={};let code=0;
        for(const e of dif){if(typeof e==='number')code=e;else if(typeof e==='string')info.dif[code++]=e;}}
    }
    map[k]=info;
  }
  return map;
}
function pdfDecodifica(raw,f){
  if(!f)return raw;
  let out='';
  if(f.dos){
    for(let i=0;i+1<raw.length;i+=2){
      const c=(raw.charCodeAt(i)<<8)|raw.charCodeAt(i+1);
      if(f.uni&&f.uni.m[c]!==undefined)out+=f.uni.m[c];
      else if(c>=32&&c<0x2FFF)out+=String.fromCharCode(c);
    }
    return out;
  }
  for(let i=0;i<raw.length;i++){
    const c=raw.charCodeAt(i);
    if(f.uni&&f.uni.m[c]!==undefined){out+=f.uni.m[c];continue;}
    if(f.dif&&f.dif[c]!==undefined){out+=pdfGlifo(f.dif[c]);continue;}
    out+=String.fromCharCode(PDF_WIN[c]||c);
  }
  return out;
}

/* --- Texto de una página, con su posición ---------------------------------- */
const pdfMul=(a,b)=>[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],
                     a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],
                     a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]];
async function pdfContenido(doc,s,res,ctm0,items,imgs,prof){
  const fuentes=await pdfFuentes(doc,res);
  let ctm=ctm0.slice(),pila=[];
  let tm=null,tlm=null,tf=null,tfs=10,tl=0,tc=0,th=1;
  let i=0,ops=[];
  function mostrar(raw){
    if(!tm){tm=[1,0,0,1,0,0];tlm=tm.slice();}
    const txt=pdfDecodifica(raw,tf);
    if(txt){
      const m=pdfMul(tm,ctm),esc=Math.hypot(m[0],m[1])||1;
      const tam=Math.abs(tfs*esc)||10;
      if(txt.trim())items.push({x:m[4],y:m[5],t:txt,tam});
      // avance aproximado: basta para separar celdas dibujadas en varios trozos
      const av=(txt.length*0.5*tfs+tc*txt.length)*th;
      tm=pdfMul([1,0,0,1,av,0],tm);
    }
  }
  while(i<s.length){
    i=pdfSalta(s,i);if(i>=s.length)break;
    const c=s[i];
    if(c==='('){const r=pdfCadena(s,i);ops.push(r[0]);i=r[1];continue;}
    if(c==='<'||c==='['||c==='/'||/[-+.\d]/.test(c)){
      const r=pdfValor(s,i);ops.push(r[0]);i=r[1]>i?r[1]:i+1;continue;}
    let j=i;while(j<s.length&&/[A-Za-z*'"0-9]/.test(s[j]))j++;
    if(j===i){i++;ops.length=0;continue;}
    const op=s.slice(i,j);i=j;
    const n=ops.length;
    try{
      if(op==='q')pila.push(ctm.slice());
      else if(op==='Q')ctm=pila.pop()||ctm;
      else if(op==='cm'&&n>=6)ctm=pdfMul(ops.slice(n-6).map(Number),ctm);
      else if(op==='BT'){tm=[1,0,0,1,0,0];tlm=tm.slice();}
      else if(op==='ET'){tm=null;tlm=null;}
      else if(op==='Tf'&&n>=2){tf=fuentes[String(ops[n-2]||'').replace(/^\//,'')]||null;tfs=+ops[n-1]||10;}
      else if(op==='TL'&&n>=1)tl=+ops[n-1]||0;
      else if(op==='Tc'&&n>=1)tc=+ops[n-1]||0;
      else if(op==='Tz'&&n>=1)th=(+ops[n-1]||100)/100;
      else if((op==='Td'||op==='TD')&&n>=2){
        if(op==='TD')tl=-(+ops[n-1]||0);
        tlm=pdfMul([1,0,0,1,+ops[n-2]||0,+ops[n-1]||0],tlm||[1,0,0,1,0,0]);tm=tlm.slice();}
      else if(op==='Tm'&&n>=6){tlm=ops.slice(n-6).map(Number);tm=tlm.slice();}
      else if(op==='T*'){tlm=pdfMul([1,0,0,1,0,-tl],tlm||[1,0,0,1,0,0]);tm=tlm.slice();}
      else if(op==='Tj'&&n>=1){const v=ops[n-1];if(v&&v.s!==undefined)mostrar(v.s);}
      else if((op==="'"||op==='"')&&n>=1){
        tlm=pdfMul([1,0,0,1,0,-tl],tlm||[1,0,0,1,0,0]);tm=tlm.slice();
        const v=ops[n-1];if(v&&v.s!==undefined)mostrar(v.s);}
      else if(op==='TJ'&&n>=1){
        const arr=ops[n-1];
        if(Array.isArray(arr)){
          // un TJ dibuja una celda entera: se junta en un solo trozo y los
          // ajustes de separación grandes se traducen a un espacio
          let raw='',hueco=false,f=tf;
          const partes=[];
          for(const e of arr){
            if(typeof e==='number'){if(e<-160)hueco=true;continue;}
            if(e&&e.s!==undefined){
              if(hueco&&partes.length)partes.push({sep:true});
              partes.push({s:e.s});hueco=false;}
          }
          let txt='';
          for(const p of partes)txt+=p.sep?' ':pdfDecodifica(p.s,f);
          if(txt){
            if(!tm){tm=[1,0,0,1,0,0];tlm=tm.slice();}
            const m=pdfMul(tm,ctm),esc=Math.hypot(m[0],m[1])||1;
            if(txt.trim())items.push({x:m[4],y:m[5],t:txt,tam:Math.abs(tfs*esc)||10});
            tm=pdfMul([1,0,0,1,(txt.length*0.5*tfs+tc*txt.length)*th,0],tm);
          }
        }}
      else if(op==='BI'){                     // imagen en línea: saltar sus datos
        const fin=s.indexOf('EI',i);i=fin<0?s.length:fin+2;}
      else if(op==='Do'&&n>=1&&prof<3){
        const nm=String(ops[n-1]||'').replace(/^\//,'');
        const r=await doc.val(res);
        const xo=r?await doc.val(r.XObject):null;
        const ref=xo?xo[nm]:undefined;
        const fo=ref!==undefined?await doc.val(ref):null;
        if(fo&&fo.dict&&fo.dict.Subtype==='/Image'){
          // La matriz coloca la imagen: el cuadrado unidad se estira hasta su
          // tamaño real, así que de ahí salen esquina, ancho y alto en la página
          const an=Math.hypot(ctm[0],ctm[1]),al=Math.hypot(ctm[2],ctm[3]);
          if(an>0.5&&al>0.5)imgs.push({x:Math.min(ctm[4],ctm[4]+ctm[0]+ctm[2]),
            y:Math.min(ctm[5],ctm[5]+ctm[1]+ctm[3]),w:an,h:al,
            clave:(ref&&ref.r!==undefined)?'o'+ref.r:'p'+prof+'_'+nm+'_'+imgs.length,ref});
        }
        else if(fo&&fo.dict&&fo.dict.Subtype==='/Form'){
          const data=await pdfDatos(doc,fo);
          if(data){
            const mtx=await doc.val(fo.dict.Matrix);
            const c2=(Array.isArray(mtx)&&mtx.length===6)?pdfMul(mtx.map(Number),ctm):ctm;
            await pdfContenido(doc,pdfLat1(data),
              fo.dict.Resources!==undefined?fo.dict.Resources:res,c2,items,imgs,prof+1);
          }
        }}
    }catch(e){}
    ops.length=0;
  }
}
async function pdfItems(doc,pg){
  const items=[],imgs=[];
  const cont=pg.dict.Contents;
  const lista=Array.isArray(await doc.val(cont))?await doc.val(cont):[cont];
  let s='';
  for(const c of lista){
    const o=await doc.val(c);
    if(!o||!o.raw)continue;
    const data=await pdfDatos(doc,o);
    if(data)s+=pdfLat1(data)+'\n';
  }
  if(s)await pdfContenido(doc,s,pg.Resources,[1,0,0,1,0,0],items,imgs,0);
  return {items,imgs};
}

/* --- Los iconos del rutómetro -----------------------------------------------
   Las flechas de giro y las señales de peligro van como imágenes dentro del
   PDF. Casi siempre son un color plano más una máscara de transparencia que
   lleva el dibujo, así que hay que recomponer las dos en un lienzo. */
function pdfB64(u8){
  let s='';const CH=0x8000;
  for(let i=0;i<u8.length;i+=CH)s+=String.fromCharCode.apply(null,u8.subarray(i,i+CH));
  return btoa(s);
}
function pdfMuestra(d,off,idx,bpc){
  if(bpc===8)return d[off+idx];
  if(bpc===16)return d[off+idx*2];
  const bit=idx*bpc,by=off+(bit>>3),sh=8-bpc-(bit&7);
  return (d[by]>>sh)&((1<<bpc)-1);
}
async function pdfColorEsp(doc,cs,prof){
  cs=await doc.val(cs);
  if(typeof cs==='string'){
    if(cs==='/DeviceRGB'||cs==='/CalRGB')return {n:3};
    if(cs==='/DeviceCMYK')return {n:4};
    return {n:1};
  }
  if(Array.isArray(cs)&&cs.length&&(prof||0)<4){
    const fam=cs[0];
    if(fam==='/ICCBased'){
      const st=await doc.val(cs[1]);
      const n=(st&&st.dict)?(+(await doc.val(st.dict.N))||3):3;
      return {n};
    }
    if(fam==='/Indexed'||fam==='/I'){
      const base=await pdfColorEsp(doc,cs[1],(prof||0)+1);
      const look=await doc.val(cs[3]);
      let pal=null;
      if(look&&look.s!==undefined){
        pal=new Uint8Array(look.s.length);
        for(let i=0;i<look.s.length;i++)pal[i]=look.s.charCodeAt(i)&255;
      }else if(look&&look.raw)pal=await pdfDatos(doc,look);
      if(pal)return {n:1,pal,paln:base.n};
    }
    if(fam==='/CalGray')return {n:1};
    if(fam==='/Lab')return {n:3};
    if(fam==='/Separation')return {n:1,inv:true};
    if(fam==='/DeviceN')return {n:Array.isArray(cs[1])?cs[1].length:1,inv:true};
  }
  return {n:1};
}
async function pdfImagenURL(doc,ref){
  const o=await doc.val(ref);
  if(!o||!o.raw||!o.dict)return null;
  const d=o.dict;
  const W=+(await doc.val(d.Width))||0,H=+(await doc.val(d.Height))||0;
  if(!W||!H||W*H>4000000)return null;
  let filtros=await doc.val(d.Filter);
  if(!Array.isArray(filtros))filtros=filtros?[filtros]:[];
  const ult=filtros[filtros.length-1];
  if(ult==='/DCTDecode'||ult==='/DCT')                 // JPEG: lo pinta el navegador
    return filtros.length===1?'data:image/jpeg;base64,'+pdfB64(o.raw):null;
  if(ult==='/JPXDecode'||ult==='/JBIG2Decode'||ult==='/CCITTFaxDecode')return null;
  const datos=await pdfDatos(doc,o);
  if(!datos)return null;
  const mascara=(await doc.val(d.ImageMask))===true;
  const bpc=mascara?1:(+(await doc.val(d.BitsPerComponent))||8);
  const cs=mascara?{n:1}:await pdfColorEsp(doc,d.ColorSpace);
  const fila=Math.ceil(W*cs.n*bpc/8);
  if(datos.length<fila*H*0.6)return null;              // imagen incompleta
  const max=(1<<bpc)-1;
  const inv=Array.isArray(await doc.val(d.Decode))&&(await doc.val(d.Decode))[0]===1;
  const px=new Uint8ClampedArray(W*H*4);
  for(let y=0;y<H;y++){
    const off=y*fila;
    for(let x=0;x<W;x++){
      const p=(y*W+x)*4;
      if(mascara){
        let v=pdfMuestra(datos,off,x,1);
        if(inv)v=1-v;
        px[p]=px[p+1]=px[p+2]=0;px[p+3]=v?0:255;       // 0 = se pinta
        continue;
      }
      let r,g,b;
      if(cs.pal){
        const i0=pdfMuestra(datos,off,x,bpc)*cs.paln;
        if(cs.paln>=3){r=cs.pal[i0];g=cs.pal[i0+1];b=cs.pal[i0+2];}
        else r=g=b=cs.pal[i0];
      }else{
        const c=k=>pdfMuestra(datos,off,x*cs.n+k,bpc)*255/max;
        if(cs.n>=4){const cy=c(0),mg=c(1),am=c(2),kn=c(3);
          r=255-Math.min(255,cy+kn);g=255-Math.min(255,mg+kn);b=255-Math.min(255,am+kn);}
        else if(cs.n===3){r=c(0);g=c(1);b=c(2);}
        else {r=g=b=cs.inv?255-c(0):c(0);}
      }
      px[p]=r;px[p+1]=g;px[p+2]=b;px[p+3]=255;
    }
  }
  // la transparencia viaja aparte, en la máscara suave
  const smRef=d.SMask!==undefined?d.SMask:undefined;
  if(!mascara&&smRef!==undefined){
    const sm=await doc.val(smRef);
    if(sm&&sm.raw&&sm.dict){
      const sw=+(await doc.val(sm.dict.Width))||0,sh=+(await doc.val(sm.dict.Height))||0;
      const sbpc=+(await doc.val(sm.dict.BitsPerComponent))||8;
      const sd=await pdfDatos(doc,sm);
      if(sd&&sw&&sh){
        const sfila=Math.ceil(sw*sbpc/8),smax=(1<<sbpc)-1;
        for(let y=0;y<H;y++){
          const sy=Math.min(sh-1,Math.floor(y*sh/H));
          for(let x=0;x<W;x++){
            const sx=Math.min(sw-1,Math.floor(x*sw/W));
            px[(y*W+x)*4+3]=pdfMuestra(sd,sy*sfila,sx,sbpc)*255/smax;
          }
        }
      }
    }
  }
  try{
    const cv=document.createElement('canvas');cv.width=W;cv.height=H;
    cv.getContext('2d').putImageData(new ImageData(px,W,H),0,0);
    return cv.toDataURL('image/png');
  }catch(e){return null;}
}
// Cada imagen se adjudica a la línea de texto que tiene más cerca
function pdfImgsPorLinea(lineas,imgs){
  for(const l of lineas)l.imgs=[];
  if(!lineas.length||!imgs.length)return;
  // tamaño de letra habitual de la tabla, no el del título
  const tams=lineas.map(l=>l.items[0]?l.items[0].tam:9).sort((a,b)=>a-b);
  const tamMed=tams[tams.length>>1]||9;
  for(const g of imgs){
    if(g.h>Math.max(34,tamMed*4)||g.w>Math.max(80,tamMed*9))continue;   // logos, fondos
    const cy=g.y+g.h/2;
    let mejor=null,md=1e9;
    for(const l of lineas){
      const tam=l.items[0]?l.items[0].tam:9;
      const d=Math.abs((l.y+tam*0.35)-cy);
      if(d<md){md=d;mejor=l;}
    }
    // el icono suele ir centrado en una celda más alta que la línea de texto,
    // así que se admite bastante separación: siempre gana la línea más cercana
    const tam=mejor&&mejor.items[0]?mejor.items[0].tam:9;
    if(mejor&&md<=Math.max(13,tam*2.4))mejor.imgs.push(g);
  }
  for(const l of lineas)l.imgs.sort((a,b)=>a.x-b.x);
}

/* --- De trozos de texto sueltos a filas «punto km + descripción» ----------- */
const pdfAncho=it=>it.t.length*0.5*it.tam;
function pdfEsKm(t){return /^\s*\d{1,3}(?:[.,]\d{1,3})?\s*$/.test(t);}
// Muchos rutómetros van a dos columnas por hoja: se busca el pasillo en blanco
function pdfBandas(items){
  const minX=Math.min(...items.map(i=>i.x));
  const maxX=Math.max(...items.map(i=>i.x+pdfAncho(i)));
  const anch=maxX-minX;
  const todo=[[minX-1,maxX+1]];
  if(anch<120)return todo;
  const bins=120,bin=anch/bins,ocup=new Array(bins).fill(0);
  for(const it of items){
    const a=Math.floor((it.x-minX)/bin),b=Math.ceil((it.x+pdfAncho(it)-minX)/bin);
    for(let k=Math.max(0,a);k<Math.min(bins,b+1);k++)ocup[k]++;
  }
  let mejor=null,ini=-1;
  const desde=Math.floor(bins*0.3),hasta=Math.ceil(bins*0.7);
  for(let k=desde;k<=hasta;k++){
    if(!ocup[k]){if(ini<0)ini=k;}
    else{if(ini>=0&&k-ini>=7&&(!mejor||k-ini>mejor[1]-mejor[0]))mejor=[ini,k];ini=-1;}
  }
  if(ini>=0&&hasta-ini>=7&&(!mejor||hasta-ini>mejor[1]-mejor[0]))mejor=[ini,hasta];
  if(!mejor)return todo;
  const corte=minX+(mejor[0]+mejor[1])/2*bin;
  const kms=a=>a.filter(i=>pdfEsKm(i.t)).length;
  const izq=items.filter(i=>i.x<corte),der=items.filter(i=>i.x>=corte);
  return (kms(izq)>=3&&kms(der)>=3)?[[minX-1,corte],[corte,maxX+1]]:todo;
}
// Agrupa en líneas lo que comparte altura en la página (ya dentro de una banda)
function pdfLineas(items){
  const list=items.filter(i=>i.t.trim());
  if(!list.length)return [];
  const lineas=[];
  const arr=list.slice().sort((a,z)=>(z.y-a.y)||(a.x-z.x));
  let act=null;
  for(const it of arr){
    const tol=Math.max(2.5,it.tam*0.5);
    if(act&&Math.abs(act.y-it.y)<=tol)act.items.push(it);
    else{act={y:it.y,items:[it]};lineas.push(act);}
  }
  for(const l of lineas){
    l.items.sort((a,z)=>a.x-z.x);
    let t='';
    l.items.forEach((it,k)=>{
      if(k){
        const p=l.items[k-1];
        const hueco=it.x-(p.x+pdfAncho(p));
        if(hueco>p.tam*0.22||/\s$/.test(t))t=t.replace(/\s+$/,'')+' ';
      }
      t+=it.t;
    });
    l.texto=t.replace(/\s+/g,' ').trim();
  }
  return lineas;
}
const PDF_RX_NUM=/^\s*(\d{1,3}(?:[.,]\d{1,3})?)\s*(?:km\.?|kms\.?|m\.?)?(?=\s|$)/i;
const PDF_RX_CAB=/^(km|p\.?\s?k\.?|punto|parcial(es)?|total|itinerario|descripci[óo]n|observaciones|tramo|dist(ancia)?\.?|alt(itud|ura)?\.?|hora|leyenda|s[ií]mbolo)\b/i;
function pdfFilas(lineas){
  const filas=[];
  for(const l of lineas){
    const t=l.texto;
    if(!t)continue;
    if(/^(p[áa]g(ina)?\.?\s*\d+|\d+\s*\/\s*\d+|-\s*\d+\s*-)$/i.test(t))continue;   // pies
    const nums=[];let resto=t;
    for(let k=0;k<4;k++){
      const m=PDF_RX_NUM.exec(resto);
      if(!m)break;
      const v=parseFloat(m[1].replace(',','.'));
      if(!isFinite(v))break;
      nums.push(v);resto=resto.slice(m[0].length).replace(/^[\s.:·|-]+/,'');
      if(k===3)break;
    }
    const imgs=(l.imgs||[]).slice();
    if(!nums.length){
      // línea sin punto km: suele ser la continuación de la descripción anterior
      const ant=filas[filas.length-1];
      if(ant&&t.length>2&&t.length<200&&!PDF_RX_CAB.test(t)){
        ant.texto=(ant.texto+' '+t).trim();
        for(const g of imgs)ant.imgs.push(g);
      }
      continue;
    }
    if(PDF_RX_CAB.test(resto)&&!filas.length)continue;    // cabecera con números
    filas.push({nums,texto:resto.trim(),imgs});
  }
  return filas;
}
/* Los rutómetros de carretera son tablas de verdad: altitud, km recorridos, km
   que faltan, parcial, itinerario, carretera y horarios de paso. Leer la línea
   de izquierda a derecha no basta, porque no todas las filas traen todos los
   datos; hay que quedarse con la posición de cada columna en la página.
   Devuelve null si la página no tiene pinta de tabla, y entonces se recurre a
   pdfFilas(), que lee cada línea como texto corrido. */
function pdfTabla(lineas,reg,base){
  const items=[];
  for(const l of lineas)for(const it of l.items)items.push(it);
  if(items.length<10)return null;
  // 1) columnas: se agrupan los bordes izquierdos de todo lo escrito
  const cols=[];let act=null;
  for(const it of items.slice().sort((a,b)=>a.x-b.x)){
    const tol=Math.max(6,it.tam*0.9);
    if(act&&it.x-act.x1<=tol&&it.x-act.x0<=24){act.items.push(it);act.x1=it.x;}
    else{act={x0:it.x,x1:it.x,items:[it]};cols.push(act);}
  }
  if(cols.length<2)return null;
  for(const c of cols){
    c.chars=c.items.reduce((a,it)=>a+it.t.trim().length,0);
    c.media=c.chars/c.items.length;
    c.pnum=c.items.filter(it=>pdfEsKm(it.t)).length/c.items.length;
  }
  // 2) la descripción es la columna que más texto acumula
  let desc=null;
  for(const c of cols)if(c.pnum<=0.6&&(!desc||c.chars>desc.chars))desc=c;
  if(!desc||desc.media<6)return null;
  // 3) por la derecha, la descripción acaba donde empieza una columna de
  //    apuntes cortos (la carretera, la hora de paso…)
  //    (tiene que ser una columna de verdad, presente en muchas filas: un dato
  //    suelto de la cabecera no puede recortar la descripción)
  let limite=Infinity;
  const minFilas=Math.max(3,lineas.length*0.3);
  for(const c of cols)
    if(c.x0>desc.x1+2&&c.items.length>=minFilas&&
       c.media<Math.max(8,desc.media*0.45)&&c.x0<limite)limite=c.x0;
  // 4) columnas de cifras, anotadas por su posición para que una misma columna
  //    conserve su sitio en todas las páginas del rutómetro
  const numCols=cols.filter(c=>c.items.length>=3&&c.pnum>=0.6);
  if(!numCols.length)return null;
  const idx=numCols.map(c=>{
    const rel=Math.round(c.x0-base);
    let j=reg.findIndex(r=>Math.abs(r-rel)<14);
    if(j<0){reg.push(rel);j=reg.length-1;}
    return j;
  });
  const filas=[];
  for(const l of lineas){
    const nums=[];
    numCols.forEach((c,k)=>{
      const it=l.items.find(i=>i.x>=c.x0-3&&i.x<=c.x1+3&&pdfEsKm(i.t));
      if(it)nums[idx[k]]=parseFloat(it.t.trim().replace(',','.'));
    });
    let texto=l.items.filter(i=>i.x>=desc.x0-3&&i.x<limite)
      .map(i=>i.t.trim()).join(' ').replace(/\s+/g,' ').trim();
    texto=texto.replace(/(\s\d{1,2}[:.]\d{2}){1,8}\s*$/,'').trim();   // horarios de paso
    // Iconos: primero los de la columna de maniobras (a la izquierda del
    // itinerario) y después las señales metidas dentro de la descripción
    const imgs=(l.imgs||[]).filter(g=>g.x<limite)
      .map(g=>({x:g.x,clave:g.clave,ref:g.ref,zona:g.x>=desc.x0-3?'aviso':'maniobra'}))
      .sort((a,b)=>(a.zona==='aviso'?1:0)-(b.zona==='aviso'?1:0)||a.x-b.x);
    if(!nums.some(v=>isFinite(v))){
      const ant=filas[filas.length-1];
      if(ant&&texto.length>2&&texto.length<200&&!PDF_RX_CAB.test(texto)){
        ant.texto=(ant.texto+' '+texto).trim();
        for(const g of imgs)ant.imgs.push(g);
      }
      continue;
    }
    if(!texto&&!nums.length&&!imgs.length)continue;
    filas.push({nums,texto,imgs});
  }
  return filas.length>=3?filas:null;
}
// Filas de una página: primero por columnas y, si no cuadra, línea a línea
function pdfFilasPagina(items,imgs,reg){
  const list=items.filter(i=>i.t.trim());
  if(!list.length)return [];
  const out=[];
  for(const b of pdfBandas(list)){
    const sub=list.filter(i=>i.x>=b[0]&&i.x<b[1]);
    if(!sub.length)continue;
    const lin=pdfLineas(sub);
    pdfImgsPorLinea(lin,(imgs||[]).filter(g=>g.x+g.w/2>=b[0]&&g.x+g.w/2<b[1]));
    // la referencia es donde empieza el texto de la banda, no el corte entre
    // bandas: así una misma columna cae en el mismo sitio en las dos mitades
    const base=Math.min.apply(null,sub.map(i=>i.x));
    const t=pdfTabla(lin,reg,base);
    for(const f of (t||pdfFilas(lin)))out.push(f);
  }
  return out;
}
// ¿Qué columna de cifras es el punto kilométrico? La acumulada crece siempre;
// si ninguna lo hace, lo más probable es que sean parciales y haya que sumarlos.
function pdfCifra(v){return (Math.round(v*10)/10).toString().replace('.',',');}
function pdfModos(filas){
  const modos=[];
  const ncol=Math.min(6,Math.max(1,...filas.map(f=>f.nums.length)));
  for(let c=0;c<ncol;c++){
    const v=filas.map(f=>f.nums[c]).filter(x=>isFinite(x));
    if(v.length<Math.max(3,Math.round(filas.length*0.5)))continue;
    let saltos=0;for(let i=1;i<v.length;i++)if(v[i]<v[i-1]-0.05)saltos++;
    const etq=(c+1)+'ª columna';
    modos.push({id:'a'+c,col:c,suma:false,saltos,max:Math.max.apply(null,v),
      txt:`${etq} · ${pdfCifra(v[0])} → ${pdfCifra(v[v.length-1])}`});
    modos.push({id:'s'+c,col:c,suma:true,saltos:0,max:v.reduce((a,b)=>a+b,0),
      txt:`${etq} · parciales (suman ${pdfCifra(v.reduce((a,b)=>a+b,0))})`});
  }
  if(!modos.length)modos.push({id:'a0',col:0,suma:false,saltos:0,max:0,txt:'1ª columna'});
  return modos;
}
/* Se puntúa cada posibilidad: penaliza retroceder (el punto km solo crece) y,
   si ya hay una ruta cargada, alejarse de su longitud. Así no se confunde la
   columna del punto km con la de altitudes o con la de kilómetros que faltan. */
function pdfMejorModo(modos){
  let total=null;
  try{if(rutaActivaOK())total=rutaCum[rutaCum.length-1]/1000;}catch(e){}
  let mejor=null,mejorP=Infinity;
  for(const m of modos){
    let p=m.saltos*6;
    if(m.suma)p+=1.5;                         // ante la duda, la columna acumulada
    if(total)p+=Math.min(12,Math.abs(m.max-total)/Math.max(1,total)*10);
    else if(m.max>600)p+=40;                  // sumar altitudes da cifras absurdas
    else if(m.max>400)p+=4;                   // 400 km de rutómetro no es lo normal
    if(p<mejorP){mejorP=p;mejor=m;}
  }
  return mejor?mejor.id:'a0';
}
function pdfKms(filas,modo,desfase){
  const m=/^([as])(\d)$/.exec(modo)||['','a','0'];
  const col=+m[2],suma=m[1]==='s';
  let acc=0;
  return filas.map(f=>{
    const v=f.nums[col];
    if(!isFinite(v))return null;
    if(suma){acc+=v;return acc+desfase;}
    return v+desfase;
  });
}

/* --- Símbolos deducidos del texto ------------------------------------------
   El PDF no trae los iconos del rutómetro en un sitio del que se puedan sacar
   con garantías, así que se dibujan aquí a partir de lo que dice cada línea. */
const PDF_SVG={
  recto:'<path d="M24 43V13"/><path d="M13 23 24 11 35 23"/>',
  der:'<path d="M13 43V25q0-9 9-9h14"/><path d="M29 8 40 16 29 24"/>',
  izq:'<path d="M35 43V25q0-9-9-9H12"/><path d="M19 8 8 16 19 24"/>',
  rotonda:'<circle cx="24" cy="21" r="11"/><path d="M24 44V32"/><path d="M35 13 40 6"/>',
  cruce:'<path d="M24 44V6"/><path d="M5 23h38"/>',
  meta:'<path d="M13 44V7h24l-6 9 6 9H13"/>',
  inicio:'<circle cx="24" cy="24" r="12"/><circle cx="24" cy="24" r="4"/>',
  aviso:'<path d="M24 7 43 40H5Z"/><path d="M24 19v10"/><path d="M24 34v.5"/>',
  agua:'<path d="M24 7c9 13 13 17 13 23a13 13 0 0 1-26 0c0-6 4-10 13-23Z"/>',
  cima:'<path d="M4 39 18 15l8 11 5-7 13 20Z"/>',
  bajada:'<path d="M9 11 38 37"/><path d="M38 23v15H23"/>',
  puente:'<path d="M4 33h40"/><path d="M11 41V29"/><path d="M37 41V29"/><path d="M11 27q13-13 26 0"/>',
  tunel:'<path d="M10 42V26a14 14 0 0 1 28 0v16"/><path d="M10 42h28"/>',
  pueblo:'<path d="M8 26 24 11l16 15"/><path d="M13 26v15h22V26"/>'};
const PDF_CLAVES=[
  [/\bmeta\b|llegada|final de (la )?(ruta|etapa|recorrido)/i,'meta'],
  [/rotonda|glorieta/i,'rotonda'],
  [/t[úu]nel/i,'tunel'],
  [/puente|pasarela|vado/i,'puente'],
  [/fuente|manantial|abrevadero|avituallamiento|agua potable/i,'agua'],
  [/puerto|collado|alto de|cima|cumbre|pico\b|repecho|subida|ascenso/i,'cima'],
  [/bajada|descenso|pendiente/i,'bajada'],
  [/peligro|precauci[óo]n|cuidado|atenci[óo]n|barranco|paso\b|obst[áa]culo/i,'aviso'],
  [/pueblo|localidad|aldea|casco urbano|traves[íi]a|n[úu]cleo|urbano/i,'pueblo'],
  [/cruce|encrucijada|intersecci[óo]n|bifurcaci[óo]n/i,'cruce'],
  [/izquierda|izqda?\.|\bizq\b/i,'izq'],
  [/derecha|dcha?\.|\bdcha\b/i,'der'],
  [/todo recto|de frente|contin[úu]a|continuar|seguir|recto/i,'recto'],
  [/salida|inicio|comienzo|km\s*0\b|punto de partida/i,'inicio']];
const _pdfSimbCache={};
function pdfSimboloClave(txt){
  for(const [rx,k] of PDF_CLAVES)if(rx.test(txt))return k;
  return null;
}
function pdfSimbolo(txt){
  const k=pdfSimboloClave(txt);
  return k?pdfSimboloURL(k):null;
}
function pdfSimboloURL(k){
  if(_pdfSimbCache[k])return _pdfSimbCache[k];
  const color=(k==='aviso'||k==='meta')?'#b3261e':'#1f4a2b';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48" '
    +'fill="none" stroke="'+color+'" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">'
    +PDF_SVG[k]+'</svg>';
  return _pdfSimbCache[k]='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}

/* --- Ventana de revisión ---------------------------------------------------- */
let RUTPDF={filas:[],nombre:'',modos:[]};
async function importarRutometroPDF(file){
  aviso('Leyendo el rutómetro en PDF…',6000);
  const u8=new Uint8Array(await file.arrayBuffer());
  if(pdfLat1(u8.subarray(0,2048)).indexOf('%PDF')<0)throw new Error('el archivo no parece un PDF');
  const doc=pdfAbrir(u8);
  await doc.expandir();
  const pgs=await pdfPaginas(doc);
  if(!pgs.length)throw new Error('no se han encontrado páginas legibles');
  let filas=[],reg=[];        // reg: columnas de cifras comunes a todas las páginas
  for(const pg of pgs.slice(0,60)){
    try{
      const {items,imgs}=await pdfItems(doc,pg);
      filas=filas.concat(pdfFilasPagina(items,imgs,reg));
    }catch(e){}
  }
  if(!filas.length)throw new Error('no se ha encontrado ninguna línea con punto kilométrico. '
    +'Si el PDF es un escaneo o una foto, no lleva texto dentro y no hay nada que leer');
  // Los iconos del rutómetro: cada imagen se descodifica una sola vez, por muchas
  // filas en que se repita la misma flecha o la misma señal
  const cache={};
  for(const f of filas){
    f.iconos=[];f.parp=[];f.maniobra=false;f.nMan=0;f.nAvi=0;
    for(const g of (f.imgs||[]).slice(0,4)){
      if(cache[g.clave]===undefined){
        try{cache[g.clave]=await pdfImagenURL(doc,g.ref);}catch(e){cache[g.clave]=null;}
      }
      if(!cache[g.clave])continue;
      const esAviso=g.zona==='aviso';                    // señal dentro del itinerario
      f.iconos.push(cache[g.clave]);f.parp.push(esAviso);
      if(esAviso)f.nAvi++;else{f.maniobra=true;f.nMan++;} // columna de maniobras
    }
    delete f.imgs;
  }
  RUTPDF={filas,nombre:file.name.replace(/\.pdf$/i,''),modos:pdfModos(filas)};
  abrirRevisionPDF();
}
function abrirRevisionPDF(){
  const sel=document.getElementById('rutpdf-col');
  sel.innerHTML=RUTPDF.modos.map(m=>`<option value="${m.id}">${m.txt}</option>`).join('');
  sel.value=pdfMejorModo(RUTPDF.modos);
  document.getElementById('rutpdf-off').value='0';
  document.getElementById('rutpdf-info').textContent=
    `"${RUTPDF.nombre}" · ${RUTPDF.filas.length} líneas detectadas. Revísalas y quita lo que sobre.`;
  cerrarPreguntaRutom();
  document.getElementById('rutpdf-tabla').innerHTML='';   // que no se recoja la tabla anterior
  pintarRevisionPDF();
  document.getElementById('rutpdf').style.display='flex';
}
// Antes de repintar se recogen las correcciones hechas a mano, para no perderlas
// al cambiar la columna del punto km, el desfase o los símbolos
function recogerRevisionPDF(){
  document.querySelectorAll('#rutpdf-tabla .rp-row').forEach(row=>{
    const f=RUTPDF.filas[+row.dataset.i];if(!f)return;
    f.texto=row.querySelector('input[type=text]').value;
    f.off=!row.querySelector('input[type=checkbox]').checked;
  });
}
function pintarRevisionPDF(){
  const cont=document.getElementById('rutpdf-tabla');
  recogerRevisionPDF();
  const modo=document.getElementById('rutpdf-col').value;
  const kms=pdfKms(RUTPDF.filas,modo,parseFloat(document.getElementById('rutpdf-off').value)||0);
  const simb=document.getElementById('rutpdf-simb').checked;
  let html='<div class="rp-head"><span></span><span>Km</span><span></span><span>Itinerario</span></div>';
  RUTPDF.filas.forEach((f,i)=>{
    const km=kms[i];
    const ics=pdfIconosFila(f,simb);
    html+=`<div class="rp-row" data-i="${i}">
      <input type="checkbox" ${f.off?'':'checked'}>
      <input type="number" step="0.1" value="${km==null?'':km.toFixed(2)}">
      <span class="rp-ics">${ics.map(x=>`<img class="rp-simb" src="${x.u}" alt="">`).join('')}</span>
      <input type="text" value="${(f.texto||'').replace(/"/g,'&quot;')}">
    </div>`;
  });
  cont.innerHTML=html;
  cont.querySelectorAll('.rp-row').forEach(row=>{
    const cb=row.querySelector('input[type=checkbox]');
    const sync=()=>{row.classList.toggle('off',!cb.checked);
      RUTPDF.filas[+row.dataset.i].off=!cb.checked;};
    cb.addEventListener('change',sync);sync();
  });
}
function cerrarRevisionPDF(){document.getElementById('rutpdf').style.display='none';}
/* Mandan los iconos que trae el propio PDF. El símbolo deducido del texto entra
   donde el rutómetro no pone ninguno y, además, delante de las señales de
   peligro cuando esa fila no trae icono en la columna de maniobras. */
function pdfIconosFila(f,simb){
  const out=(f.iconos||[]).map((u,i)=>({u,aviso:!!(f.parp&&f.parp[i])}));
  const k=simb?pdfSimboloClave(f.texto||''):null;
  if(k&&!f.maniobra)out.unshift({u:pdfSimboloURL(k),aviso:k==='aviso'});
  return out;
}
function aplicarRevisionPDF(){
  const simb=document.getElementById('rutpdf-simb').checked;
  const filas=[];
  document.querySelectorAll('#rutpdf-tabla .rp-row').forEach(row=>{
    if(!row.querySelector('input[type=checkbox]').checked)return;
    const km=parseFloat(row.querySelector('input[type=number]').value);
    if(!isFinite(km))return;
    const texto=row.querySelector('input[type=text]').value.trim();
    const f=RUTPDF.filas[+row.dataset.i]||{};
    const ics=pdfIconosFila({iconos:f.iconos,parp:f.parp,maniobra:f.maniobra,texto},simb);
    filas.push({fila:filas.length+1,km,texto,nMan:f.nMan||0,nAvi:f.nAvi||0,
      iconos:ics.map(x=>x.u),parp:ics.map(x=>x.aviso)});
  });
  if(!filas.length){aviso('No queda ninguna fila marcada',3500);return;}
  filas.sort((a,b)=>a.km-b.km);
  filas.forEach((f,i)=>f.fila=i+1);
  rutomOlvidar();   // el guardado anterior ya no vale: manda el nuevo
  RUTOM.datos=filas;RUTOM.nombre=RUTPDF.nombre;RUTOM.origen='pdf';RUTOM.desfase=0;
  cerrarRevisionPDF();
  rutomPintar();renderRutometro();renderDerecha();
  if(perfil)dibujarPerfilChart();
  // El desglose deja ver de un vistazo si el PDF ha soltado sus iconos
  const man=filas.reduce((a,f)=>a+(f.nMan||0),0);
  const avi=filas.reduce((a,f)=>a+(f.nAvi||0),0);
  aviso(`Rutómetro "${RUTOM.nombre}": ${filas.length} puntos · ${man} iconos de maniobra`
    +` · ${avi} señales del itinerario`
    +(RUTOM.fuera?` · ${RUTOM.fuera} fuera de la traza`:''),7000);
}
document.getElementById('rutpdf-col').addEventListener('change',pintarRevisionPDF);
document.getElementById('rutpdf-off').addEventListener('change',pintarRevisionPDF);
document.getElementById('rutpdf-simb').addEventListener('change',pintarRevisionPDF);
document.getElementById('rutpdf-ok').addEventListener('click',aplicarRevisionPDF);
document.getElementById('rutpdf-cancel').addEventListener('click',cerrarRevisionPDF);
document.getElementById('rutpdf-todo').addEventListener('click',()=>{
  const cbs=[...document.querySelectorAll('#rutpdf-tabla input[type=checkbox]')];
  const marcar=cbs.some(c=>!c.checked);
  cbs.forEach(c=>{if(c.checked!==marcar){c.checked=marcar;c.dispatchEvent(new Event('change'));}});
});
document.getElementById('rutpdf').addEventListener('click',e=>{
  if(e.target.id==='rutpdf')cerrarRevisionPDF();
});

/* ===================== STREET VIEW =====================
   Empotrar el panorama exige clave de API de Google, así que se abre la vista
   oficial en otra pestaña, ya orientada en el sentido de la marcha. */
let svModo=false,svUltimo=null;
/* El panorama se empotra con el embed sin clave de Google. El parámetro pb lleva
   1d=latitud, 2d=longitud, 3f=rumbo, 4f=inclinación, 5f=campo de visión; el rumbo
   es el de la ruta en ese punto, así que siempre se mira en el sentido de la marcha. */
function svURL(ll,heading){
  return 'https://www.google.com/maps/embed?pb=!6m7!1m6!2m2!1d'+ll.lat.toFixed(6)
    +'!2d'+ll.lng.toFixed(6)+'!3f'+Math.round(((heading%360)+360)%360)+'!4f0!5f1';
}
/* Marca el punto consultado sobre la traza: un disco azul con el cono del rumbo,
   para ver de un vistazo dónde y hacia dónde se está mirando en el panorama. */
let svMarcador=null;
function svIcono(heading){
  return L.divIcon({className:'',iconSize:[46,46],iconAnchor:[23,23],
    html:`<div style="position:relative;width:46px;height:46px;transform:rotate(${Math.round(heading)}deg)">
      <svg width="46" height="46" viewBox="0 0 46 46">
        <defs><linearGradient id="svcono" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color="#2f6dd0" stop-opacity=".6"/>
          <stop offset="1" stop-color="#2f6dd0" stop-opacity="0"/></linearGradient></defs>
        <path d="M23 23 L9 1 L37 1 Z" fill="url(#svcono)"/>
        <circle cx="23" cy="23" r="8.5" fill="#2f6dd0" stroke="#fff" stroke-width="3"/>
      </svg></div>`});
}
function svMarcar(ll,heading,d){
  if(svMarcador)map.removeLayer(svMarcador);
  svMarcador=L.marker(ll,{icon:svIcono(heading),zIndexOffset:1200,interactive:false}).addTo(map);
  svUltimo={ll,heading,d};
  if(perfil)dibujarPerfilChart();          // para que aparezca también en la gráfica
}
/* Mapa de Google del mismo punto, empotrado sin clave: q= sitúa el marcador,
   z= el nivel de zoom y t=k pide la vista de satélite con calles encima. */
let svMapaOn=false;
function svMapaURL(ll){
  return 'https://maps.google.com/maps?q='+ll.lat.toFixed(6)+','+ll.lng.toFixed(6)
    +'&z=17&t=k&output=embed';
}
function svPintarMapa(){
  const f=document.getElementById('sv-mapa');
  // si aún no se ha pinchado un punto, al menos sitúa por el centro del mapa
  const ll=svUltimo?svUltimo.ll:map.getCenter();
  if(svMapaOn){const u=svMapaURL(ll);if(f.src!==u)f.src=u;f.style.display='block';}
  else{f.style.display='none';f.src='about:blank';}
  document.getElementById('sv-mapa-btn').classList.toggle('activo',svMapaOn);
}
function svAbrir(ll,heading,titulo,d){
  const w=document.getElementById('sv-win');
  document.getElementById('sv-frame').src=svURL(ll,heading);
  document.getElementById('sv-tit').textContent=titulo||'Street View';
  w.style.display='block';
  svMarcar(ll,heading,d);
  svPintarMapa();                          // sigue al panorama si está desplegado
  svPintarNav();
  return svURL(ll,heading);
}
/* Recorrer la ruta desde la propia ventana: el panorama del embed es de otro
   origen y no deja saber si te has desplazado dentro de él, así que el avance
   lo manda la app y así panorama, marcador y mapa se mueven siempre juntos. */
function svIrA(d){
  if(!rutaActivaOK())return null;
  const total=rutaCum[rutaCum.length-1];
  d=Math.max(0,Math.min(d,total));
  const p=puntoEnPK(d);if(!p)return null;
  // se mira unos metros más allá; al llegar al final, el rumbo se toma de atrás
  const q=puntoEnPK(Math.min(d+20,total)),r=puntoEnPK(Math.max(0,d-20));
  const h=(q&&q.distanceTo(p)>1)?rumbo(p,q):(r&&r.distanceTo(p)>1?rumbo(r,p):(svUltimo?svUltimo.heading:0));
  const falta=Math.max(0,total-d);
  return svAbrir(p,h,'PK '+(d/1000).toFixed(2)+' km · faltan '+(falta/1000).toFixed(2)+' km · rumbo '+Math.round(h)+'°',d);
}
function svPintarNav(){
  const total=rutaActivaOK()?rutaCum[rutaCum.length-1]:0;
  const d=svUltimo?svUltimo.d:null;
  // PK recorrido / total y, detrás, lo que queda hasta el final de la ruta
  const falta=(d==null)?null:Math.max(0,total-d);
  document.getElementById('sv-pk').textContent=
    d==null?'—':(d/1000).toFixed(2)+' / '+(total/1000).toFixed(2)+' km · faltan '+(falta/1000).toFixed(2);
  document.getElementById('sv-atras').disabled=(d==null||d<=0);
  document.getElementById('sv-alante').disabled=(d==null||d>=total);
}
function svPaso(signo){
  if(!svUltimo)return;
  const paso=+document.getElementById('sv-paso').value||50;
  svIrA(svUltimo.d+signo*paso);
}
document.getElementById('sv-atras').addEventListener('click',()=>svPaso(-1));
document.getElementById('sv-alante').addEventListener('click',()=>svPaso(1));
function svCerrar(){
  document.getElementById('sv-win').style.display='none';
  document.getElementById('sv-frame').src='about:blank';
  document.getElementById('sv-mapa').src='about:blank';
  document.getElementById('sv-mapa').style.display='none';
  if(svMarcador){map.removeLayer(svMarcador);svMarcador=null;}
  svUltimo=null;
  svPintarNav();
  if(perfil)dibujarPerfilChart();
}
function svDesdeClic(ll){
  if(!rutaActivaOK()){aviso('Necesitas una ruta activa para usar Street View',3500);return null;}
  const i=nearestIdx(ll),p=rutaCoords[i];
  // exige que la pulsación caiga cerca de la traza, no en cualquier sitio
  const a=map.latLngToContainerPoint(ll),b=map.latLngToContainerPoint(p);
  if(a.distanceTo(b)>45){aviso('Pulsa sobre la línea de la ruta',3000);return null;}
  return svIrA(rutaCum[i]);                // el PK manda; el rumbo lo pone svIrA
}
document.getElementById('sv-cerrar').addEventListener('click',svCerrar);
document.getElementById('sv-mapa-btn').addEventListener('click',()=>{
  svMapaOn=!svMapaOn;svPintarMapa();
});
document.getElementById('sv-abrir').addEventListener('click',()=>{
  if(!svUltimo)return;
  window.open('https://www.google.com/maps/@?api=1&map_action=pano&viewpoint='
    +svUltimo.ll.lat.toFixed(6)+','+svUltimo.ll.lng.toFixed(6)
    +'&heading='+Math.round(svUltimo.heading),'_blank','noopener');
});
document.getElementById('btn-sv').addEventListener('click',()=>{
  svModo=!svModo;
  document.getElementById('btn-sv').classList.toggle('activo',svModo);
  if(svModo){
    // los modos de pulsación son excluyentes entre sí
    if(typeof puntoModo!=='undefined'&&puntoModo){const c=document.getElementById('pb-cerrar');if(c)c.click();}
    if(typeof planModo!=='undefined'&&planModo)cerrarPlan();
    if(typeof borrarModo!=='undefined'&&borrarModo&&typeof btnBorrar!=='undefined')btnBorrar.click();
    aviso('Street View activado: pulsa un punto de la ruta',4000);
  }else{svCerrar();aviso('Street View desactivado',2000);}
});
map.on('click',e=>{if(svModo)svDesdeClic(e.latlng);});

/* ===================== VIENTO SUPERPUESTO =====================
   Rejilla de flechas sobre el mapa. Ojo: open-meteo da la dirección DE DONDE
   viene el viento (convenio meteorológico), así que se gira 180° para que la
   flecha apunte HACIA DONDE se dirige, que es lo que se pide. */
const VIENTO={on:false,capa:null,cargando:false,timer:null,sig:'',datos:[]};
// El pane de marcadores no rota con el mapa: si el modo brújula está activo hay
// que sumar el rumbo del mapa o las flechas señalarían un rumbo equivocado.
function vientoBearing(){try{return (rotacionOK&&typeof map.getBearing==='function')?(map.getBearing()||0):0;}catch(e){return 0;}}
const ROSA=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSO','SO','OSO','O','ONO','NO','NNO'];
function rumboTexto(d){return ROSA[Math.round(((d%360)+360)%360/22.5)%16];}
function vientoColor(v){return v<5?'#4aa3df':v<15?'#2e9e5b':v<25?'#c9a21e':v<40?'#e08e2e':v<60?'#d9534f':'#8e24aa';}
function vientoIcono(dirDesde,vel){
  const hacia=((dirDesde+180)%360+360)%360,c=vientoColor(vel);
  const giro=(hacia+vientoBearing())%360;
  const html=`<div style="position:relative;width:40px;height:48px;pointer-events:none">
    <div style="position:absolute;left:3px;top:0;width:34px;height:34px;transform:rotate(${giro}deg)">
      <svg width="34" height="34" viewBox="0 0 34 34"><g stroke="${c}" stroke-width="3.6" fill="none" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 1px 1.5px rgba(255,255,255,.95))"><path d="M17 4 L17 29"/><path d="M17 4 L10.5 12.5"/><path d="M17 4 L23.5 12.5"/></g></svg>
    </div>
    <div style="position:absolute;left:0;top:33px;width:40px;text-align:center;font:700 10px Montserrat,system-ui;color:#1a1a1a">
      <span style="background:rgba(255,255,255,.9);border-radius:4px;padding:0 3px">${Math.round(vel)}</span></div>
  </div>`;
  return L.divIcon({className:'',html,iconSize:[40,48],iconAnchor:[20,24]});
}
// Repinta con los datos ya descargados (se usa también al girar el mapa)
function vientoPintar(){
  if(!VIENTO.capa)return;
  VIENTO.capa.clearLayers();
  for(const d of VIENTO.datos){
    const hacia=((d.dir+180)%360+360)%360;
    L.marker([d.lat,d.lng],{icon:vientoIcono(d.dir,d.vel),keyboard:false})
      .bindPopup(`<b>Viento</b><br>${Math.round(d.vel)} km/h<br>sopla hacia el ${rumboTexto(hacia)} (${Math.round(hacia)}°)`)
      .addTo(VIENTO.capa);
  }
}
async function vientoCargar(){
  if(!VIENTO.on||VIENTO.cargando)return;
  const b=map.getBounds(),z=map.getZoom();
  // una firma por encuadre y hora evita repetir la misma petición
  const sig=[z,b.getSouth().toFixed(2),b.getWest().toFixed(2),b.getNorth().toFixed(2),b.getEast().toFixed(2),new Date().getUTCHours()].join('|');
  if(sig===VIENTO.sig)return;
  VIENTO.cargando=true;
  const nx=5,ny=4,lats=[],lngs=[];
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    lats.push(b.getSouth()+(b.getNorth()-b.getSouth())*(j+0.5)/ny);
    lngs.push(b.getWest()+(b.getEast()-b.getWest())*(i+0.5)/nx);
  }
  try{
    const url='https://api.open-meteo.com/v1/forecast?latitude='+lats.map(v=>v.toFixed(4)).join(',')
      +'&longitude='+lngs.map(v=>v.toFixed(4)).join(',')
      +'&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=kmh';
    const r=await fetch(url);if(!r.ok)throw new Error('http');
    let j=await r.json();if(!Array.isArray(j))j=[j];
    VIENTO.datos=[];
    j.forEach((o,k)=>{
      const c=o&&o.current;if(!c||c.wind_speed_10m==null)return;
      VIENTO.datos.push({lat:lats[k],lng:lngs[k],dir:c.wind_direction_10m,vel:c.wind_speed_10m});
    });
    vientoPintar();
    VIENTO.sig=sig;
    if(!VIENTO.datos.length)aviso('Sin datos de viento para esta zona',3500);
  }catch(e){aviso('No se pudo cargar el viento (¿sin conexión?)',4000);}
  finally{VIENTO.cargando=false;}
}
document.getElementById('btn-viento').addEventListener('click',()=>{
  VIENTO.on=!VIENTO.on;
  document.getElementById('btn-viento').classList.toggle('activo',VIENTO.on);
  if(VIENTO.on){
    if(!VIENTO.capa)VIENTO.capa=L.layerGroup();
    VIENTO.capa.addTo(map);VIENTO.sig='';vientoCargar();
    aviso('Viento activado: las flechas apuntan hacia donde sopla',4000);
  }else if(VIENTO.capa)map.removeLayer(VIENTO.capa);
});
map.on('moveend',()=>{if(!VIENTO.on)return;clearTimeout(VIENTO.timer);VIENTO.timer=setTimeout(vientoCargar,700);});
// al girar el mapa (modo brújula) basta con repintar: los datos no cambian
map.on('rotate rotateend',()=>{if(VIENTO.on&&VIENTO.datos.length)vientoPintar();});

/* ===================== VISTA 3D DE LA RUTA (three.js) =====================
   Extruye la traza como "cortina" vertical coloreada por pendiente sobre una
   rejilla, al estilo del visor 3D de VeloViewer. Usa perfil.pts (que ya trae
   .ll con lat/lng), así que no necesita datos de terreno adicionales. */
const V3D={ren:null,esc:null,cam:null,grupo:null,grid:null,raf:null,
  yaw:-0.85,pitch:0.32,dist:1,radio:1,cen:null,arr:false};

function v3dRGB(s){const m=/rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(colorSlope(s));
  return m?[+m[1]/255,+m[2]/255,+m[3]/255]:[.5,.5,.5];}

// Construye la cortina + línea de cresta + sombra en el suelo
function v3dGeometria(stretch){
  const p=perfil.pts.filter(q=>q.ll);if(p.length<2)return null;
  const lat0=p.reduce((a,q)=>a+q.ll.lat,0)/p.length,lng0=p.reduce((a,q)=>a+q.ll.lng,0)/p.length;
  const kx=Math.cos(lat0*Math.PI/180)*111320,ky=110540,emin=perfil.min;
  const P=q=>({x:(q.ll.lng-lng0)*kx,z:-(q.ll.lat-lat0)*ky,y:(q.e-emin)*stretch});
  const pos=[],col=[],cre=[],som=[];
  let minx=1e9,maxx=-1e9,minz=1e9,maxz=-1e9,maxy=0;
  for(let i=0;i<p.length-1;i++){
    const a=P(p[i]),b=P(p[i+1]);
    const dd=Math.max(1,p[i+1].d-p[i].d);
    const c=v3dRGB((p[i+1].e-p[i].e)/dd*100);
    // dos triángulos: (a0,a1,b1) y (a0,b1,b0)
    pos.push(a.x,0,a.z, a.x,a.y,a.z, b.x,b.y,b.z,
             a.x,0,a.z, b.x,b.y,b.z, b.x,0,b.z);
    for(let k=0;k<6;k++)col.push(c[0],c[1],c[2]);
    cre.push(a.x,a.y,a.z);som.push(a.x,0,a.z);
    minx=Math.min(minx,a.x);maxx=Math.max(maxx,a.x);
    minz=Math.min(minz,a.z);maxz=Math.max(maxz,a.z);maxy=Math.max(maxy,a.y);
  }
  const u=P(p[p.length-1]);cre.push(u.x,u.y,u.z);som.push(u.x,0,u.z);
  minx=Math.min(minx,u.x);maxx=Math.max(maxx,u.x);minz=Math.min(minz,u.z);maxz=Math.max(maxz,u.z);maxy=Math.max(maxy,u.y);
  return {pos,col,cre,som,cen:[(minx+maxx)/2,maxy/2,(minz+maxz)/2],
    radio:Math.max(300,Math.max(maxx-minx,maxz-minz,maxy)*0.75)};
}

function v3dRender(){
  if(!V3D.ren)return;
  const g=v3dGeometria(+document.getElementById('v3d-stretch').value);
  if(!g)return;
  if(V3D.grupo){V3D.esc.remove(V3D.grupo);V3D.grupo.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});}
  const grupo=new THREE.Group();
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(g.pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(g.col,3));
  grupo.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide})));
  const gc=new THREE.BufferGeometry();gc.setAttribute('position',new THREE.Float32BufferAttribute(g.cre,3));
  grupo.add(new THREE.Line(gc,new THREE.LineBasicMaterial({color:0x1a1a1a})));
  const gs=new THREE.BufferGeometry();gs.setAttribute('position',new THREE.Float32BufferAttribute(g.som,3));
  grupo.add(new THREE.Line(gs,new THREE.LineBasicMaterial({color:0x9aa39d})));
  V3D.esc.add(grupo);V3D.grupo=grupo;V3D.cen=g.cen;
  if(!V3D.arr){V3D.radio=g.radio;V3D.dist=g.radio*2.6;V3D.arr=true;}
  if(V3D.grid)V3D.esc.remove(V3D.grid);
  const lado=Math.ceil(g.radio*3/2500)*2500;
  V3D.grid=new THREE.GridHelper(lado,Math.max(2,lado/2500),0x8e968f,0xbcc3bd);
  V3D.grid.position.set(g.cen[0],0,g.cen[2]);
  V3D.grid.visible=document.getElementById('v3d-grid').checked;
  V3D.esc.add(V3D.grid);
}

function v3dCamara(){
  const c=V3D.cen||[0,0,0],ph=Math.max(0.05,Math.min(1.5,V3D.pitch));
  V3D.cam.position.set(
    c[0]+V3D.dist*Math.cos(ph)*Math.sin(V3D.yaw),
    c[1]+V3D.dist*Math.sin(ph),
    c[2]+V3D.dist*Math.cos(ph)*Math.cos(V3D.yaw));
  V3D.cam.lookAt(c[0],c[1],c[2]);
}

function v3dLeyenda(){
  const cv=document.getElementById('v3d-ley-cv'),ctx=cv.getContext('2d');
  ctx.clearRect(0,0,cv.width,cv.height);
  const x=4,yT=8,yB=cv.height-8,h=yB-yT;
  for(let i=0;i<=h;i++){ctx.fillStyle=colorSlope(20-(i/h)*40);ctx.fillRect(x,yT+i,10,1);}
  ctx.strokeStyle='rgba(90,100,95,.55)';ctx.strokeRect(x+.5,yT+.5,9,h-1);
  ctx.font='9px Montserrat,system-ui';ctx.fillStyle='#4a554f';ctx.textAlign='left';ctx.textBaseline='middle';
  for(const v of [20,10,0,-10,-20])ctx.fillText((v>0?'+':'')+v+'%',x+13,yT+((20-v)/40)*h);
}

function v3dAbrir(){
  if(!perfil||!perfil.pts.some(q=>q.ll)){aviso('Primero crea una ruta con perfil de elevación',4000);return;}
  if(typeof THREE==='undefined'){aviso('La vista 3D no está disponible',4000);return;}
  const cont=document.getElementById('v3d');cont.classList.add('on');
  const cv=document.getElementById('v3d-cv');
  if(!V3D.ren){
    try{V3D.ren=new THREE.WebGLRenderer({canvas:cv,antialias:true});}
    catch(e){cont.classList.remove('on');aviso('Tu dispositivo no soporta WebGL',4500);return;}
    V3D.ren.setClearColor(0xf2f4f3,1);
    V3D.esc=new THREE.Scene();
    V3D.cam=new THREE.PerspectiveCamera(48,1,1,400000);
    v3dEventos(cv);
  }
  V3D.arr=false;v3dRender();v3dLeyenda();v3dAjustar();
  document.getElementById('v3d-stats').textContent=
    `${(perfil.total/1000).toFixed(1)} km · ↑ ${Math.round(perfil.asc)} m · ${Math.round(perfil.min)}–${Math.round(perfil.max)} m`;
  if(!V3D.raf)(function bucle(){V3D.raf=requestAnimationFrame(bucle);v3dCamara();V3D.ren.render(V3D.esc,V3D.cam);})();
}
function v3dCerrar(){document.getElementById('v3d').classList.remove('on');
  if(V3D.raf){cancelAnimationFrame(V3D.raf);V3D.raf=null;}}
function v3dAjustar(){
  if(!V3D.ren)return;const c=document.getElementById('v3d');
  const w=c.clientWidth,h=c.clientHeight;if(w<10||h<10)return;
  V3D.ren.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
  V3D.ren.setSize(w,h,false);V3D.cam.aspect=w/h;V3D.cam.updateProjectionMatrix();
}

// Órbita mínima con puntero + rueda + pellizco (sin dependencias extra)
function v3dEventos(cv){
  let arr=false,px=0,py=0,pinch=0;
  cv.addEventListener('pointerdown',e=>{arr=true;px=e.clientX;py=e.clientY;cv.setPointerCapture(e.pointerId);});
  cv.addEventListener('pointermove',e=>{if(!arr)return;
    V3D.yaw-=(e.clientX-px)*0.008;V3D.pitch+=(e.clientY-py)*0.006;px=e.clientX;py=e.clientY;});
  const fin=e=>{arr=false;try{cv.releasePointerCapture(e.pointerId);}catch(_){}};
  cv.addEventListener('pointerup',fin);cv.addEventListener('pointercancel',fin);
  cv.addEventListener('wheel',e=>{e.preventDefault();
    V3D.dist=Math.max(V3D.radio*0.25,Math.min(V3D.radio*14,V3D.dist*(e.deltaY<0?0.88:1.14)));},{passive:false});
  cv.addEventListener('touchmove',e=>{
    if(e.touches.length!==2)return;e.preventDefault();
    const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
    if(pinch)V3D.dist=Math.max(V3D.radio*0.25,Math.min(V3D.radio*14,V3D.dist*(pinch/d)));
    pinch=d;},{passive:false});
  cv.addEventListener('touchend',()=>{pinch=0;});
}
document.getElementById('pz-3d').addEventListener('click',v3dAbrir);
document.getElementById('v3d-cerrar').addEventListener('click',v3dCerrar);
document.getElementById('v3d-stretch').addEventListener('input',()=>{if(V3D.ren)v3dRender();});
document.getElementById('v3d-grid').addEventListener('change',e=>{if(V3D.grid)V3D.grid.visible=e.target.checked;});
window.addEventListener('resize',v3dAjustar);

document.getElementById('perfil-toggle').addEventListener('click',()=>{const pf=document.getElementById('perfil');pf.classList.toggle('colapsado');document.getElementById('perfil-toggle').textContent=pf.classList.contains('colapsado')?'▴':'▾';setTimeout(()=>{map.invalidateSize();if(perfil)dibujarPerfilChart();ajustarColumnas();},260);});
ajustarColumnas();
window.addEventListener('resize',()=>{if(perfil)dibujarPerfilChart();});

/* ===================== 10b. OCULTAR/VER RUTA + BUSCAR COORDENADAS ===================== */
document.getElementById('btn-ruta').addEventListener('click',()=>{
  if(!rutaLayer)return;const br=document.getElementById('btn-ruta');
  rutaVisible=!rutaVisible;
  if(rutaVisible){rutaLayer.addTo(map);br.classList.remove('activo');br.textContent='🛣️';br.title='Ocultar ruta';aviso('Ruta visible');}
  else{map.removeLayer(rutaLayer);br.classList.add('activo');br.textContent='🚫';br.title='Ver ruta';aviso('Ruta oculta');}
});

/* --- Exportación KML/KMZ --- */
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function kmlFromGeoJSON(gj,nombre){let pm='';(gj.features||[]).forEach(f=>{const p=f.properties||{};const nm=p.name||p.Name||'Elemento';const g=f.geometry;if(!g)return;let ico=p.icono||p.icon||'';if(esImg(ico))ico=IMG_BY_ID[ico].lab;if(g.type==='Point'){pm+=`<Placemark><name>${esc(ico?ico+' '+nm:nm)}</name><Point><coordinates>${g.coordinates[0]},${g.coordinates[1]},0</coordinates></Point></Placemark>`;}else if(g.type==='LineString'){pm+=`<Placemark><name>${esc(nm)}</name><Style><LineStyle><color>ff1a00e2</color><width>4</width></LineStyle></Style><LineString><tessellate>1</tessellate><coordinates>${g.coordinates.map(c=>c[0]+','+c[1]+',0').join(' ')}</coordinates></LineString></Placemark>`;}else if(g.type==='Polygon'){pm+=`<Placemark><name>${esc(nm)}</name><Polygon><outerBoundaryIs><LinearRing><coordinates>${g.coordinates[0].map(c=>c[0]+','+c[1]+',0').join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;}else if(g.type==='MultiLineString'){g.coordinates.forEach(line=>{pm+=`<Placemark><name>${esc(nm)}</name><LineString><coordinates>${line.map(c=>c[0]+','+c[1]+',0').join(' ')}</coordinates></LineString></Placemark>`;});}});return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(nombre)}</name>${pm}</Document></kml>`;}
async function descargarKMZ(gj,nombre){try{const zip=new JSZip();zip.file('doc.kml',kmlFromGeoJSON(gj,nombre));const blob=await zip.generateAsync({type:'blob',mimeType:'application/vnd.google-earth.kmz'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(nombre||'export').replace(/[^\w\-]+/g,'_')+'.kmz';document.body.appendChild(a);a.click();a.remove();}catch(e){aviso('No se pudo exportar KMZ: '+e.message,4000);}}

/* === Iconos PNG (señales de ruta) para puntos === */
const ICON_IMGS=[{"id": "baden", "lab": "Badén", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHBvbHlnb24gcG9pbnRzPSI1MC4wMCwxMC4wMCA4LjAwLDgzLjAwIDkyLjAwLDgzLjAwIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTciIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cG9seWdvbiBwb2ludHM9IjUwLjAwLDEwLjAwIDguMDAsODMuMDAgOTIuMDAsODMuMDAiIGZpbGw9IiNkODIzMmEiIHN0cm9rZT0iI2Q4MjMyYSIgc3Ryb2tlLXdpZHRoPSIxMCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwb2x5Z29uIHBvaW50cz0iNTAuMDAsMjguMDEgMjMuNTQsNzQuMDAgNzYuNDYsNzQuMDAiIGZpbGw9IiNmZmYiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTI4LDY5IEwyOCw2NC44IFEyOCw2NCAyOSw2NCBMMzcsNjQgQzM4LjYsNTMuMiA2MS40LDUzLjIgNjMsNjQgTDcxLDY0IFE3Miw2NCA3Miw2NC44IEw3Miw2OSBaIiBmaWxsPSIjMWExYTFhIiBzdHJva2U9IiMxYTFhMWEiIHN0cm9rZS13aWR0aD0iMS42IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PC9zdmc+"}, {"id": "peligro", "lab": "Peligro", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHBvbHlnb24gcG9pbnRzPSI1MC4wMCwxMC4wMCA4LjAwLDgzLjAwIDkyLjAwLDgzLjAwIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTciIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cG9seWdvbiBwb2ludHM9IjUwLjAwLDEwLjAwIDguMDAsODMuMDAgOTIuMDAsODMuMDAiIGZpbGw9IiNkODIzMmEiIHN0cm9rZT0iI2Q4MjMyYSIgc3Ryb2tlLXdpZHRoPSIxMCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwb2x5Z29uIHBvaW50cz0iNTAuMDAsMjguMDEgMjMuNTQsNzQuMDAgNzYuNDYsNzQuMDAiIGZpbGw9IiNmZmYiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTQ1LjUsMzcgTDU0LjUsMzcgTDUzLDYxIEw0Nyw2MSBaIiBmaWxsPSIjMWExYTFhIiBzdHJva2U9IiMxYTFhMWEiIHN0cm9rZS13aWR0aD0iMyIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxjaXJjbGUgY3g9IjUwIiBjeT0iNjguNSIgcj0iNC42IiBmaWxsPSIjMWExYTFhIi8+PC9zdmc+"}, {"id": "paso_estrecho", "lab": "Paso estrecho", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHBvbHlnb24gcG9pbnRzPSI1MC4wMCwxMC4wMCA4LjAwLDgzLjAwIDkyLjAwLDgzLjAwIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTciIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cG9seWdvbiBwb2ludHM9IjUwLjAwLDEwLjAwIDguMDAsODMuMDAgOTIuMDAsODMuMDAiIGZpbGw9IiNkODIzMmEiIHN0cm9rZT0iI2Q4MjMyYSIgc3Ryb2tlLXdpZHRoPSIxMCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwb2x5Z29uIHBvaW50cz0iNTAuMDAsMjguMDEgMjMuNTQsNzQuMDAgNzYuNDYsNzQuMDAiIGZpbGw9IiNmZmYiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTMxLDcxIEw0MCw0NSBMNDUsNDUgTDM4LDcxIFoiIGZpbGw9IiMxYTFhMWEiIHN0cm9rZT0iIzFhMWExYSIgc3Ryb2tlLXdpZHRoPSIyLjYiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cGF0aCBkPSJNNjksNzEgTDYwLDQ1IEw1NSw0NSBMNjIsNzEgWiIgZmlsbD0iIzFhMWExYSIgc3Ryb2tlPSIjMWExYTFhIiBzdHJva2Utd2lkdGg9IjIuNiIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjwvc3ZnPg=="}, {"id": "rotonda", "lab": "Rotonda", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHBvbHlnb24gcG9pbnRzPSI1MC4wMCwxMC4wMCA4LjAwLDgzLjAwIDkyLjAwLDgzLjAwIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTciIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cG9seWdvbiBwb2ludHM9IjUwLjAwLDEwLjAwIDguMDAsODMuMDAgOTIuMDAsODMuMDAiIGZpbGw9IiNkODIzMmEiIHN0cm9rZT0iI2Q4MjMyYSIgc3Ryb2tlLXdpZHRoPSIxMCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwb2x5Z29uIHBvaW50cz0iNTAuMDAsMjguMDEgMjMuNTQsNzQuMDAgNzYuNDYsNzQuMDAiIGZpbGw9IiNmZmYiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTQ0LjE5LDQ0LjYzIEExNS41LDE1LjUgMCAwIDAgMzQuNTgsNTcuMzgiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzFhMWExYSIgc3Ryb2tlLXdpZHRoPSI1LjIiIHN0cm9rZS1saW5lY2FwPSJidXR0Ii8+PHBhdGggZD0iTTMzLjM4LDY4LjgyIEwyOC40Miw1Ni43MyBMNDAuNzUsNTguMDMgWiIgZmlsbD0iIzFhMWExYSIvPjxwYXRoIGQ9Ik00MC40Niw3MS4yMSBBMTUuNSwxNS41IDAgMCAwIDU2LjMwLDczLjE2IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTFhMWEiIHN0cm9rZS13aWR0aD0iNS4yIiBzdHJva2UtbGluZWNhcD0iYnV0dCIvPjxwYXRoIGQ9Ik02Ni44MSw2OC40OCBMNTguODMsNzguODIgTDUzLjc4LDY3LjUwIFoiIGZpbGw9IiMxYTFhMWEiLz48cGF0aCBkPSJNNjUuMzUsNjEuMTYgQTE1LjUsMTUuNSAwIDAgMCA1OS4xMSw0Ni40NiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMWExYTFhIiBzdHJva2Utd2lkdGg9IjUuMiIgc3Ryb2tlLWxpbmVjYXA9ImJ1dHQiLz48cGF0aCBkPSJNNDkuODEsMzkuNzAgTDYyLjc1LDQxLjQ0IEw1NS40Nyw1MS40OCBaIiBmaWxsPSIjMWExYTFhIi8+PC9zdmc+"}, {"id": "curvas_peligrosas", "lab": "Curvas peligrosas", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHBvbHlnb24gcG9pbnRzPSI1MC4wMCwxMC4wMCA4LjAwLDgzLjAwIDkyLjAwLDgzLjAwIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTciIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cG9seWdvbiBwb2ludHM9IjUwLjAwLDEwLjAwIDguMDAsODMuMDAgOTIuMDAsODMuMDAiIGZpbGw9IiNkODIzMmEiIHN0cm9rZT0iI2Q4MjMyYSIgc3Ryb2tlLXdpZHRoPSIxMCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwb2x5Z29uIHBvaW50cz0iNTAuMDAsMjguMDEgMjMuNTQsNzQuMDAgNzYuNDYsNzQuMDAiIGZpbGw9IiNmZmYiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTQyLDcyIEw0Miw2NCBDNDIsNTYgNjAsNTggNjAsNTAgQzYwLDQzIDQ2LDQ1IDQ2LDM4IiBmaWxsPSJub25lIiBzdHJva2U9IiMxYTFhMWEiIHN0cm9rZS13aWR0aD0iOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PC9zdmc+"}, {"id": "grava_suelta", "lab": "Grava suelta", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHBvbHlnb24gcG9pbnRzPSI1MC4wMCwxMC4wMCA4LjAwLDgzLjAwIDkyLjAwLDgzLjAwIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTciIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cG9seWdvbiBwb2ludHM9IjUwLjAwLDEwLjAwIDguMDAsODMuMDAgOTIuMDAsODMuMDAiIGZpbGw9IiNkODIzMmEiIHN0cm9rZT0iI2Q4MjMyYSIgc3Ryb2tlLXdpZHRoPSIxMCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwb2x5Z29uIHBvaW50cz0iNTAuMDAsMjguMDEgMjMuNTQsNzQuMDAgNzYuNDYsNzQuMDAiIGZpbGw9IiNmZmYiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTM4LDY5IEwzOCw2NCBDMzgsNjIuNiAzOSw2MS42IDQwLjQsNjEuMyBMNDYsNjAuMiBMNTAuNSw1Ny40IEM1MS40LDU2LjkgNTIuMyw1Ni42IDUzLjMsNTYuNiBMNTguNiw1Ni42IEM1OS45LDU2LjYgNjEsNTcuMSA2MS43LDU3LjkgTDY0LjYsNjEuMiBMNjcuNCw2MS45IEM2OC45LDYyLjMgNzAsNjMuNCA3MCw2NC45IEw3MCw2OSBaIiBmaWxsPSIjMWExYTFhIiBzdHJva2U9IiMxYTFhMWEiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxjaXJjbGUgY3g9IjQ1IiBjeT0iNjkiIHI9IjUiIGZpbGw9IiMxYTFhMWEiLz48Y2lyY2xlIGN4PSI2MyIgY3k9IjY5IiByPSI1IiBmaWxsPSIjMWExYTFhIi8+PGNpcmNsZSBjeD0iMzMiIGN5PSI2NCIgcj0iMi41IiBmaWxsPSIjMWExYTFhIi8+PGNpcmNsZSBjeD0iMzEiIGN5PSI1NyIgcj0iMi4yIiBmaWxsPSIjMWExYTFhIi8+PGNpcmNsZSBjeD0iMzciIGN5PSI1MyIgcj0iMi4wIiBmaWxsPSIjMWExYTFhIi8+PGNpcmNsZSBjeD0iNDMiIGN5PSI0OCIgcj0iMS45IiBmaWxsPSIjMWExYTFhIi8+PGNpcmNsZSBjeD0iMzYiIGN5PSI0NSIgcj0iMS43IiBmaWxsPSIjMWExYTFhIi8+PGNpcmNsZSBjeD0iNDQiIGN5PSI0MSIgcj0iMS41IiBmaWxsPSIjMWExYTFhIi8+PC9zdmc+"}, {"id": "curva_peligrosa_izquierda", "lab": "Curva peligrosa a la izquierda", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHBvbHlnb24gcG9pbnRzPSI1MC4wMCwxMC4wMCA4LjAwLDgzLjAwIDkyLjAwLDgzLjAwIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTciIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cG9seWdvbiBwb2ludHM9IjUwLjAwLDEwLjAwIDguMDAsODMuMDAgOTIuMDAsODMuMDAiIGZpbGw9IiNkODIzMmEiIHN0cm9rZT0iI2Q4MjMyYSIgc3Ryb2tlLXdpZHRoPSIxMCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwb2x5Z29uIHBvaW50cz0iNTAuMDAsMjguMDEgMjMuNTQsNzQuMDAgNzYuNDYsNzQuMDAiIGZpbGw9IiNmZmYiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTU2LDc0IEw1Niw2MSBDNTYsNTMgNDIsNTMgNDIsNDQiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzFhMWExYSIgc3Ryb2tlLXdpZHRoPSI4LjUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjwvc3ZnPg=="}, {"id": "curva_peligrosa_derecha", "lab": "Curva peligrosa a la derecha", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHBvbHlnb24gcG9pbnRzPSI1MC4wMCwxMC4wMCA4LjAwLDgzLjAwIDkyLjAwLDgzLjAwIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTciIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cG9seWdvbiBwb2ludHM9IjUwLjAwLDEwLjAwIDguMDAsODMuMDAgOTIuMDAsODMuMDAiIGZpbGw9IiNkODIzMmEiIHN0cm9rZT0iI2Q4MjMyYSIgc3Ryb2tlLXdpZHRoPSIxMCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwb2x5Z29uIHBvaW50cz0iNTAuMDAsMjguMDEgMjMuNTQsNzQuMDAgNzYuNDYsNzQuMDAiIGZpbGw9IiNmZmYiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTQ0LDc0IEw0NCw2MSBDNDQsNTMgNTgsNTMgNTgsNDQiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzFhMWExYSIgc3Ryb2tlLXdpZHRoPSI4LjUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjwvc3ZnPg=="}, {"id": "viento_lateral", "lab": "Viento lateral", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHBvbHlnb24gcG9pbnRzPSI1MC4wMCwxMC4wMCA4LjAwLDgzLjAwIDkyLjAwLDgzLjAwIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTciIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cG9seWdvbiBwb2ludHM9IjUwLjAwLDEwLjAwIDguMDAsODMuMDAgOTIuMDAsODMuMDAiIGZpbGw9IiNkODIzMmEiIHN0cm9rZT0iI2Q4MjMyYSIgc3Ryb2tlLXdpZHRoPSIxMCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwb2x5Z29uIHBvaW50cz0iNTAuMDAsMjguMDEgMjMuNTQsNzQuMDAgNzYuNDYsNzQuMDAiIGZpbGw9IiNmZmYiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI2IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PHBhdGggZD0iTTM3LDUxIEwzNyw3MiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMWExYTFhIiBzdHJva2Utd2lkdGg9IjQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjxwYXRoIGQ9Ik0zOSw1NCBMNjksNTkgTDY5LDY0IEwzOSw2Ny41IFoiIGZpbGw9IiMxYTFhMWEiIHN0cm9rZT0iIzFhMWExYSIgc3Ryb2tlLXdpZHRoPSIxLjYiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cGF0aCBkPSJNNDksNTUuMiBMNDksNjYuOCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmIiBzdHJva2Utd2lkdGg9IjIuNiIvPjxwYXRoIGQ9Ik01OSw1Ni45IEw1OSw2NS42IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMi42Ii8+PC9zdmc+"}, {"id": "agua", "lab": "Agua", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHJlY3QgeD0iMTIiIHk9IjYiIHdpZHRoPSI3NiIgaGVpZ2h0PSI4MCIgcng9IjE0IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTMiLz48cmVjdCB4PSIxMiIgeT0iNiIgd2lkdGg9Ijc2IiBoZWlnaHQ9IjgwIiByeD0iMTQiIGZpbGw9IiMwYjVjYWIiLz48cmVjdCB4PSIxNy41IiB5PSIxMS41IiB3aWR0aD0iNjUiIGhlaWdodD0iNjkiIHJ4PSI5LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIzIi8+PHJlY3QgeD0iNDMiIHk9IjE3IiB3aWR0aD0iMTQiIGhlaWdodD0iNy41IiByeD0iMi40IiBmaWxsPSIjZmZmIi8+PHBhdGggZD0iTTQ0LjUsMjQgTDU1LjUsMjQgTDU1LjUsMjkuNSBDNTUuNSwzMiA2MiwzNCA2Miw0MCBMNjIsNjkgQzYyLDcyLjMgNTkuOCw3NC41IDU2LjUsNzQuNSBMNDMuNSw3NC41IEM0MC4yLDc0LjUgMzgsNzIuMyAzOCw2OSBMMzgsNDAgQzM4LDM0IDQ0LjUsMzIgNDQuNSwyOS41IFoiIGZpbGw9IiNmZmYiLz48cGF0aCBkPSJNNDEuNSw1NiBDNDQsNTIuNSA0Ny41LDUyLjUgNTAsNTYgQzUyLjUsNTkuNSA1Niw1OS41IDU4LjUsNTYiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzBiNWNhYiIgc3Ryb2tlLXdpZHRoPSIzLjQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjxwYXRoIGQ9Ik00MS41LDY1IEM0NCw2MS41IDQ3LjUsNjEuNSA1MCw2NSBDNTIuNSw2OC41IDU2LDY4LjUgNTguNSw2NSIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMGI1Y2FiIiBzdHJva2Utd2lkdGg9IjMuNCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PC9zdmc+"}, {"id": "puerto_montana", "lab": "Puerto de montaña", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHJlY3QgeD0iMTIiIHk9IjYiIHdpZHRoPSI3NiIgaGVpZ2h0PSI4MCIgcng9IjE0IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTMiLz48cmVjdCB4PSIxMiIgeT0iNiIgd2lkdGg9Ijc2IiBoZWlnaHQ9IjgwIiByeD0iMTQiIGZpbGw9IiM3YTRhMWMiLz48cmVjdCB4PSIxNy41IiB5PSIxMS41IiB3aWR0aD0iNjUiIGhlaWdodD0iNjkiIHJ4PSI5LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIzIi8+PHBhdGggZD0iTTIxLDY5IEw0MCwzMSBMNTAuNSw0NiBMNTgsMzQgTDc5LDY5IFoiIGZpbGw9IiNmZmYiLz48L3N2Zz4="}, {"id": "meta_volante", "lab": "Meta volante", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHJlY3QgeD0iMTIiIHk9IjYiIHdpZHRoPSI3NiIgaGVpZ2h0PSI4MCIgcng9IjE0IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTMiLz48cmVjdCB4PSIxMiIgeT0iNiIgd2lkdGg9Ijc2IiBoZWlnaHQ9IjgwIiByeD0iMTQiIGZpbGw9IiMxYjdhM2QiLz48cmVjdCB4PSIxNy41IiB5PSIxMS41IiB3aWR0aD0iNjUiIGhlaWdodD0iNjkiIHJ4PSI5LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIzIi8+PHRleHQgeD0iNTAiIHk9IjUwIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBmb250LWZhbWlseT0ic3lzdGVtLXVpLC1hcHBsZS1zeXN0ZW0sJ1NlZ29lIFVJJyxSb2JvdG8sQXJpYWwsc2Fucy1zZXJpZiIgZm9udC1zaXplPSIzMCIgZm9udC13ZWlnaHQ9IjcwMCIgZmlsbD0iI2ZmZiIgbGV0dGVyLXNwYWNpbmc9Ii0xIj5NVjwvdGV4dD48cmVjdCB4PSIyNi4wIiB5PSI1OC4wIiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0iI2ZmZiIvPjxyZWN0IHg9IjM0LjAiIHk9IjYzLjUiIHdpZHRoPSI4LjAiIGhlaWdodD0iNS41IiBmaWxsPSIjZmZmIi8+PHJlY3QgeD0iNDIuMCIgeT0iNTguMCIgd2lkdGg9IjguMCIgaGVpZ2h0PSI1LjUiIGZpbGw9IiNmZmYiLz48cmVjdCB4PSI1MC4wIiB5PSI2My41IiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0iI2ZmZiIvPjxyZWN0IHg9IjU4LjAiIHk9IjU4LjAiIHdpZHRoPSI4LjAiIGhlaWdodD0iNS41IiBmaWxsPSIjZmZmIi8+PHJlY3QgeD0iNjYuMCIgeT0iNjMuNSIgd2lkdGg9IjguMCIgaGVpZ2h0PSI1LjUiIGZpbGw9IiNmZmYiLz48cmVjdCB4PSIyNi4wIiB5PSI2My41IiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48cmVjdCB4PSIzNC4wIiB5PSI1OC4wIiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48cmVjdCB4PSI0Mi4wIiB5PSI2My41IiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48cmVjdCB4PSI1MC4wIiB5PSI1OC4wIiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48cmVjdCB4PSI1OC4wIiB5PSI2My41IiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48cmVjdCB4PSI2Ni4wIiB5PSI1OC4wIiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48L3N2Zz4="}, {"id": "sprint_especial", "lab": "Esprint especial", "w": 44, "h": 41, "url": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0MSIgdmlld0JveD0iMCAwIDEwMCA5MiI+PHJlY3QgeD0iMTIiIHk9IjYiIHdpZHRoPSI3NiIgaGVpZ2h0PSI4MCIgcng9IjE0IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTMiLz48cmVjdCB4PSIxMiIgeT0iNiIgd2lkdGg9Ijc2IiBoZWlnaHQ9IjgwIiByeD0iMTQiIGZpbGw9IiM2YTJjOTEiLz48cmVjdCB4PSIxNy41IiB5PSIxMS41IiB3aWR0aD0iNjUiIGhlaWdodD0iNjkiIHJ4PSI5LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIzIi8+PHRleHQgeD0iNTAiIHk9IjUwIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBmb250LWZhbWlseT0ic3lzdGVtLXVpLC1hcHBsZS1zeXN0ZW0sJ1NlZ29lIFVJJyxSb2JvdG8sQXJpYWwsc2Fucy1zZXJpZiIgZm9udC1zaXplPSIzMCIgZm9udC13ZWlnaHQ9IjcwMCIgZmlsbD0iI2ZmZiIgbGV0dGVyLXNwYWNpbmc9Ii0xIj5TRTwvdGV4dD48cmVjdCB4PSIyNi4wIiB5PSI1OC4wIiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0iI2ZmZiIvPjxyZWN0IHg9IjM0LjAiIHk9IjYzLjUiIHdpZHRoPSI4LjAiIGhlaWdodD0iNS41IiBmaWxsPSIjZmZmIi8+PHJlY3QgeD0iNDIuMCIgeT0iNTguMCIgd2lkdGg9IjguMCIgaGVpZ2h0PSI1LjUiIGZpbGw9IiNmZmYiLz48cmVjdCB4PSI1MC4wIiB5PSI2My41IiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0iI2ZmZiIvPjxyZWN0IHg9IjU4LjAiIHk9IjU4LjAiIHdpZHRoPSI4LjAiIGhlaWdodD0iNS41IiBmaWxsPSIjZmZmIi8+PHJlY3QgeD0iNjYuMCIgeT0iNjMuNSIgd2lkdGg9IjguMCIgaGVpZ2h0PSI1LjUiIGZpbGw9IiNmZmYiLz48cmVjdCB4PSIyNi4wIiB5PSI2My41IiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48cmVjdCB4PSIzNC4wIiB5PSI1OC4wIiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48cmVjdCB4PSI0Mi4wIiB5PSI2My41IiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48cmVjdCB4PSI1MC4wIiB5PSI1OC4wIiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48cmVjdCB4PSI1OC4wIiB5PSI2My41IiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48cmVjdCB4PSI2Ni4wIiB5PSI1OC4wIiB3aWR0aD0iOC4wIiBoZWlnaHQ9IjUuNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwuNCkiLz48L3N2Zz4="}];
const IMG_BY_ID={}; ICON_IMGS.forEach(o=>IMG_BY_ID[o.id]=o);
function esImg(ic){return !!(ic&&IMG_BY_ID[ic]);}
function imgIcon(id){const m=IMG_BY_ID[id];return L.icon({iconUrl:m.url,iconSize:[m.w,m.h],iconAnchor:[Math.round(m.w/2),m.h],popupAnchor:[0,-m.h]});}
const _imgCache={};
function getIconImg(id){if(_imgCache[id])return _imgCache[id];const m=IMG_BY_ID[id];if(!m)return null;const im=new Image();im.src=m.url;im.onload=()=>{if(typeof perfil!=='undefined'&&perfil)dibujarPerfilChart();};_imgCache[id]=im;return im;}
/* --- Añadir puntos con iconos sobre las rutas --- */
let puntoModo=false,selIcon=ICON_IMGS[0].id;
function buildIconos(){const c=document.getElementById('pb-iconos');c.innerHTML='';ICON_IMGS.forEach(o=>{const b=document.createElement('button');b.title=o.lab;b.dataset.id=o.id;b.innerHTML=`<img src="${o.url}" alt="${o.lab}" style="height:24px;display:block;margin:auto">`;if(o.id===selIcon)b.className='sel';b.onclick=()=>{selIcon=o.id;[...c.children].forEach(x=>x.className='');b.className='sel';};c.appendChild(b);});}
buildIconos();
function repoblarTarget(){const sel=document.getElementById('pb-target');const cur=sel.value;sel.innerHTML='';Object.keys(capas).forEach(id=>{const o=document.createElement('option');o.value=id;o.textContent=capas[id].nombre;sel.appendChild(o);});const o=document.createElement('option');o.value='__new__';o.textContent='➕ Nueva capa de puntos';sel.appendChild(o);if(cur&&[...sel.options].some(x=>x.value===cur))sel.value=cur;}
function añadirPunto(latlng,nombreDef){const sel=document.getElementById('pb-target').value;const nombre=(prompt('Nombre del punto:',nombreDef||'')||'').trim();const feat={type:'Feature',properties:{name:nombre||'Punto',icono:selIcon},geometry:{type:'Point',coordinates:[latlng.lng,latlng.lat]}};if(sel==='__new__'||!capas[sel]){const nid=añadirCapaGeoJSON({type:'FeatureCollection',features:[feat]},'Puntos añadidos',{fit:false});repoblarTarget();document.getElementById('pb-target').value=nid;}else{capas[sel].grupo.addData(feat);capas[sel].geojson={type:'FeatureCollection',features:capas[sel].items.map(i=>i.feature)};guardarCapa(sel);renderDerecha();}aviso('🎯 Punto añadido',2200);}
document.getElementById('btn-punto').addEventListener('click',()=>{if(!puntoModo&&typeof planModo!=='undefined'&&planModo)cerrarPlan();puntoModo=!puntoModo;document.getElementById('btn-punto').classList.toggle('activo',puntoModo);document.getElementById('punto-bar').style.display=puntoModo?'block':'none';mapaEl.classList.toggle('add',puntoModo);if(puntoModo){repoblarTarget();refrescarPK();aviso('Elige un icono. Pulsa en el mapa o escribe el PK para colocar el punto.',3800);}});
document.getElementById('pb-cerrar').addEventListener('click',()=>{puntoModo=false;document.getElementById('btn-punto').classList.remove('activo');document.getElementById('punto-bar').style.display='none';mapaEl.classList.remove('add');});
map.on('click',e=>{if(puntoModo&&selIcon)añadirPunto(e.latlng);});
/* --- Planificar ruta pulsando puntos en el mapa ----------------------------
   Cada toque en el mapa añade un punto (salida, paradas y llegada); los puntos
   se arrastran para moverlos y se tocan para quitarlos. El trazado se pide a
   OSRM ajustado a carreteras (coche) o a caminos (a pie / bici, servidores de
   routing.openstreetmap.de), o se une en línea recta. Al «Crear ruta» el
   trazado se guarda como una capa más (se conserva, se exporta y vuelve tras
   recargar) y se pone como ruta activa con verComoRuta: perfil, PK, rutómetro
   y seguimiento funcionan igual que con un track importado. */
const PLAN_SRV={
  coche:'https://router.project-osrm.org/route/v1/driving/',
  pie:'https://routing.openstreetmap.de/routed-foot/route/v1/driving/',
  bici:'https://routing.openstreetmap.de/routed-bike/route/v1/driving/'
};
const PLAN_TXT={coche:'coche',pie:'a pie',bici:'bici',recta:'línea recta'};
let planModo=false,planPts=[],planMarcas=[],planLinea=null,planRes=null,planSeq=0,planTipo='coche';
try{const t=localStorage.getItem('rv_plan_tipo');if(t&&PLAN_TXT[t])planTipo=t;}catch(e){}
const planBar=document.getElementById('plan-bar');
function planIcono(i,n){
  const cls=i===0?'ini':(n>1&&i===n-1?'fin':'');
  return L.divIcon({className:'',html:`<div class="plan-wp ${cls}">${i+1}</div>`,iconSize:[24,24],iconAnchor:[12,12]});
}
function planPintarMarcas(){
  planMarcas.forEach(m=>map.removeLayer(m));
  planMarcas=planPts.map((ll,i)=>{
    const m=L.marker(ll,{icon:planIcono(i,planPts.length),draggable:true,zIndexOffset:1000,title:'Arrastra para mover · toca para quitar'}).addTo(map);
    m.on('dragend',()=>{planPts[i]=m.getLatLng();planCalcular();});
    m.on('click',ev=>{L.DomEvent.stop(ev);planPts.splice(i,1);planPintarMarcas();planCalcular();});
    return m;
  });
}
function planDibujar(coords,aprox){
  if(planLinea){map.removeLayer(planLinea);planLinea=null;}
  if(!coords||coords.length<2)return;
  planLinea=L.layerGroup([
    L.polyline(coords,{color:'#fff',weight:8,opacity:.9,interactive:false}),
    L.polyline(coords,{color:'#e2001a',weight:4.5,opacity:.95,dashArray:aprox?'7 8':null,interactive:false})
  ]).addTo(map);
}
function planFmtTiempo(s){const m=Math.round(s/60);if(m<60)return m+' min';return Math.floor(m/60)+' h '+String(m%60).padStart(2,'0')+' min';}
function planInfo(){
  const n=planPts.length,el=document.getElementById('plan-info');
  if(n===0)el.textContent='Pulsa en el mapa el punto de salida';
  else if(n===1)el.textContent='Pulsa el siguiente punto';
  else if(!planRes)el.textContent='Calculando…';
  else{
    const km=(cumul(planRes.coords).pop()/1000).toFixed(2);
    el.textContent=km+' km'+(planRes.dur>0?' · '+planFmtTiempo(planRes.dur):'')+' · '+n+' puntos'+(planRes.aprox?' · en línea recta':'');
  }
  document.getElementById('plan-ok').disabled=!planRes;
  document.getElementById('plan-deshacer').disabled=n===0;
  document.getElementById('plan-borrar').disabled=n===0;
  document.querySelectorAll('.plan-modos button').forEach(b=>b.classList.toggle('sel',b.dataset.m===planTipo));
}
async function planCalcular(){
  const seq=++planSeq;planRes=null;
  if(planPts.length<2){planDibujar(null);planInfo();return;}
  planInfo();
  let coords=planPts.slice(),dur=0,aprox=planTipo==='recta';
  if(!aprox){
    try{
      const url=PLAN_SRV[planTipo]+planPts.map(p=>p.lng.toFixed(6)+','+p.lat.toFixed(6)).join(';')+'?overview=full&geometries=geojson&steps=false';
      const r=await fetch(url);if(!r.ok)throw new Error('HTTP '+r.status);
      const j=await r.json();
      if(j.code!=='Ok'||!j.routes||!j.routes.length)throw new Error(j.message||j.code||'sin ruta');
      coords=j.routes[0].geometry.coordinates.map(c=>L.latLng(c[1],c[0]));dur=j.routes[0].duration||0;
    }catch(e){
      if(seq!==planSeq)return;
      aprox=true;aviso('No se pudo calcular por '+(planTipo==='coche'?'carretera':'caminos')+' (¿sin conexión?). Se une en línea recta.',4500);
    }
  }
  if(seq!==planSeq)return;                 // llegó tarde: ya hay otro cálculo en marcha
  planRes={coords,dur,aprox};
  planDibujar(coords,aprox);planInfo();
}
function abrirPlan(){
  // los modos de pulsación en el mapa son excluyentes entre sí
  if(puntoModo)document.getElementById('pb-cerrar').click();
  if(typeof svModo!=='undefined'&&svModo)document.getElementById('btn-sv').click();
  if(typeof borrarModo!=='undefined'&&borrarModo&&typeof btnBorrar!=='undefined')btnBorrar.click();
  planModo=true;planBar.style.display='block';
  mapaEl.classList.add('add');
  document.getElementById('btn-planif').classList.add('activo');
  // con toques seguidos para poner puntos, el doble toque no debe hacer zoom
  try{map.doubleClickZoom.disable();}catch(e){}
  planInfo();
  aviso('Pulsa en el mapa la salida, las paradas y la llegada de la ruta.',3800);
}
function cerrarPlan(){
  planModo=false;planSeq++;planPts=[];planRes=null;
  planPintarMarcas();planDibujar(null);
  planBar.style.display='none';
  if(!puntoModo)mapaEl.classList.remove('add');
  document.getElementById('btn-planif').classList.remove('activo');
  try{map.doubleClickZoom.enable();}catch(e){}
}
function planSalir(){
  if(planPts.length>=2&&!confirm('¿Descartar la ruta que estás planificando?'))return;
  cerrarPlan();
}
function planCrear(){
  if(!planRes)return;
  const km=(cumul(planRes.coords).pop()/1000).toFixed(1);
  const nombre='Ruta '+km+' km ('+PLAN_TXT[planRes.aprox&&planTipo!=='recta'?'recta':planTipo]+')';
  const fc={type:'FeatureCollection',features:[{type:'Feature',properties:{name:nombre},geometry:{type:'LineString',coordinates:planRes.coords.map(ll=>[+ll.lng.toFixed(6),+ll.lat.toFixed(6)])}}]};
  const id=añadirCapaGeoJSON(fc,nombre,{fit:false});
  cerrarPlan();
  verComoRuta(id);
}
document.getElementById('btn-planif').addEventListener('click',()=>{if(planModo)planSalir();else abrirPlan();});
document.getElementById('plan-x').addEventListener('click',planSalir);
document.getElementById('plan-ok').addEventListener('click',planCrear);
document.getElementById('plan-deshacer').addEventListener('click',()=>{planPts.pop();planPintarMarcas();planCalcular();});
document.getElementById('plan-borrar').addEventListener('click',()=>{planPts=[];planPintarMarcas();planCalcular();});
document.querySelectorAll('.plan-modos button').forEach(b=>b.addEventListener('click',()=>{
  planTipo=b.dataset.m;try{localStorage.setItem('rv_plan_tipo',planTipo);}catch(e){}
  planCalcular();
}));
map.on('click',e=>{
  if(!planModo)return;
  planPts.push(e.latlng);planPintarMarcas();planCalcular();
});
if(typeof hacerArrastrable==='function'){try{hacerArrastrable(planBar,planBar.querySelector('.pb-arr'));}catch(e){}}
/* --- Añadir punto en un punto kilométrico (PK) sobre la ruta activa --- */
function rutaActivaOK(){return rutaCoords&&rutaCoords.length>=2;}
function puntoEnPK(metros){if(!rutaActivaOK())return null;const total=rutaCum[rutaCum.length-1];metros=Math.max(0,Math.min(metros,total));let i=1;while(i<rutaCum.length-1&&rutaCum[i]<metros)i++;const d0=rutaCum[i-1],d1=rutaCum[i];const f=(d1-d0)>0?(metros-d0)/(d1-d0):0;const a=rutaCoords[i-1],b=rutaCoords[i];return L.latLng(a.lat+(b.lat-a.lat)*f,a.lng+(b.lng-a.lng)*f);}
function refrescarPK(){const info=document.getElementById("pb-pk-info");if(!info)return;if(rutaActivaOK()){info.textContent="ruta: "+(rutaCum[rutaCum.length-1]/1000).toFixed(2)+" km";info.style.color="#2e7d32";}else{info.textContent="sin ruta activa";info.style.color="#b04a3a";}}
function añadirPuntoPK(){if(!rutaActivaOK()){aviso("No hay ruta activa. Crea una ruta o pulsa «Ver como ruta» (📈) en un track importado.",4600);return;}const inp=document.getElementById("pb-pk");const v=parseFloat((inp.value||"").replace(",","."));if(isNaN(v)||v<0){aviso("Escribe el punto kilométrico en km (p. ej. 5.3).",2800);inp.focus();return;}const total=rutaCum[rutaCum.length-1];let metros=v*1000;if(metros>total){aviso("La ruta mide "+(total/1000).toFixed(2)+" km; el punto se coloca en el final.",3800);metros=total;}const ll=puntoEnPK(metros);if(!ll)return;let pkTxt=(metros/1000).toFixed(2).replace(/\.?0+$/,"");añadirPunto(ll,"PK "+pkTxt);seguir=false;btnRecentrar.classList.remove("activo");map.setView(ll,Math.max(map.getZoom(),15));}
document.getElementById("pb-pk-add").addEventListener("click",añadirPuntoPK);
document.getElementById("pb-pk").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();añadirPuntoPK();}});

let modoCoord='geo',geoFmt='dec';
document.querySelectorAll('.seg-b').forEach(b=>b.addEventListener('click',()=>{modoCoord=b.dataset.t;document.querySelectorAll('.seg-b').forEach(x=>x.classList.toggle('activo',x===b));document.getElementById('form-geo').style.display=modoCoord==='geo'?'flex':'none';document.getElementById('form-utm').style.display=modoCoord==='utm'?'flex':'none';}));
document.querySelectorAll('.geo-fmt').forEach(b=>b.addEventListener('click',()=>{geoFmt=b.dataset.f;document.querySelectorAll('.geo-fmt').forEach(x=>x.classList.toggle('activo',x===b));document.getElementById('geo-dec').style.display=geoFmt==='dec'?'flex':'none';document.getElementById('geo-dms').style.display=geoFmt==='dms'?'flex':'none';}));
function num(id){return parseFloat((document.getElementById(id).value||'').trim().replace(',','.'));}
function dms2dec(d,m,s,h){if(isNaN(d))return NaN;const sign=(h==='S'||h==='W'||h==='O')?-1:1;return sign*(Math.abs(d)+(isNaN(m)?0:m)/60+(isNaN(s)?0:s)/3600);}
function marcarBusqueda(ll){
  if(!searchLayer)searchLayer=L.layerGroup().addTo(map);
  const utm=UTM.fromLatLon(ll.lat,ll.lng);
  const geo=`${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}`;
  const utmTxt=`Huso ${utm.zone}${utm.hemisphere} · X ${Math.round(utm.easting)} · Y ${Math.round(utm.northing)}`;
  const m=L.marker(ll,{icon:pinIcon}).addTo(searchLayer);
  m.bindPopup(`<div style="font-weight:700;color:#1f4a2b;margin-bottom:4px">🎯 Punto buscado</div><table style="border-collapse:collapse;font-size:12.5px"><tr><td style="font-weight:600;color:#2e6b3e;padding:2px 8px 2px 0">Geográficas</td><td>${geo}</td></tr><tr><td style="font-weight:600;color:#2e6b3e;padding:2px 8px 2px 0">UTM (ETRS89)</td><td>${utmTxt}</td></tr></table><div style="text-align:right;margin-top:7px"><button class="ir-ruta" style="background:#1565c0;color:#fff;border:none;border-radius:6px;padding:5px 10px;font-size:12px;cursor:pointer">🧭 Ruta hasta aquí</button></div>`,{maxWidth:300});
  m.on('popupopen',ev=>{const b=ev.popup.getElement().querySelector('.ir-ruta');if(b)b.onclick=()=>crearRutaHacia(ll,'Punto '+geo);});
  seguir=false;btnRecentrar.classList.remove('activo');
  map.setView(ll,16);m.openPopup();
  aviso('Punto marcado · '+utmTxt,6000);
}
document.getElementById('btn-buscar').addEventListener('click',()=>{
  try{
    let ll;
    if(modoCoord==='geo'){
      let lat,lon;
      if(geoFmt==='dec'){lat=num('g-lat');lon=num('g-lon');}
      else{lat=dms2dec(num('g-lat-d'),num('g-lat-m'),num('g-lat-s'),document.getElementById('g-lat-h').value);lon=dms2dec(num('g-lon-d'),num('g-lon-m'),num('g-lon-s'),document.getElementById('g-lon-h').value);}
      if(isNaN(lat)||isNaN(lon)||lat<-90||lat>90||lon<-180||lon>180)throw new Error('Coordenadas geográficas no válidas');
      ll=L.latLng(lat,lon);
    }else{
      const z=parseInt(document.getElementById('u-huso').value,10),hemi=document.getElementById('u-hemi').value,x=num('u-x'),y=num('u-y');
      if(isNaN(z)||z<1||z>60||isNaN(x)||isNaN(y))throw new Error('Datos UTM no válidos');
      const r=UTM.toLatLon(x,y,z,hemi!=='S');
      if(isNaN(r.lat)||Math.abs(r.lat)>90||isNaN(r.lon))throw new Error('La conversión UTM está fuera de rango');
      ll=L.latLng(r.lat,r.lon);
    }
    marcarBusqueda(ll);cerrarPanel();
  }catch(e){aviso(e.message,4500);}
});

/* ===================== 10 bis. BUSCAR POR TÉRMINO MUNICIPAL =====================
   Geocodifica el nombre contra Nominatim (el buscador de OpenStreetMap, sin clave ni
   registro), limitando a España y a núcleos de población. Al elegir un resultado el
   mapa se encuadra en el término: si Nominatim devuelve el contorno administrativo se
   dibuja el límite y se ajusta a él; si no, se usa el rectángulo (boundingbox) del
   resultado, así un municipio grande y uno pequeño se ven igual de bien.
   Necesita conexión; sin ella avisa y no rompe nada. */
let muniLayer=null,muniBuscando=false;
const muniQ=document.getElementById('muni-q'),
      muniOut=document.getElementById('muni-out'),
      muniRes=document.getElementById('muni-res'),
      muniLimpiar=document.getElementById('btn-muni-limpiar');

/* Nominatim entiende featuretype=settlement como preferencia, no como filtro: buscando
   "Barrios de Luna" devuelve también el embalse, el castillo y la sierra. Se quedan aquí
   solo los lugares habitados, con los municipios (administrative) delante. */
const MUNI_TIPOS={administrative:'municipio',municipality:'municipio',city:'ciudad',
  town:'villa',village:'pueblo',hamlet:'pedanía',isolated_dwelling:'caserío',
  locality:'lugar',suburb:'barrio',quarter:'barrio'};

function muniLimpia(){
  if(muniLayer){map.removeLayer(muniLayer);muniLayer=null;}
  muniLimpiar.style.display='none';
}
muniLimpiar.addEventListener('click',()=>{muniLimpia();aviso('Municipio quitado del mapa',2500);});

function muniIr(r){
  const lat=parseFloat(r.lat),lon=parseFloat(r.lon);
  if(isNaN(lat)||isNaN(lon)){aviso('El resultado no trae coordenadas válidas',4000);return;}
  const nombre=(r.name||r.display_name||'').split(',')[0];
  muniLimpia();
  muniLayer=L.layerGroup().addTo(map);
  let limites=null;
  /* Contorno del término, cuando Nominatim lo devuelve (polygon_geojson=1) */
  if(r.geojson&&/Polygon$/.test(r.geojson.type||'')){
    try{
      const g=L.geoJSON(r.geojson,{style:{color:'#1b5fbf',weight:3,opacity:.9,fillColor:'#1b5fbf',fillOpacity:.08,dashArray:'6 4'}}).addTo(muniLayer);
      const b=g.getBounds();if(b.isValid())limites=b;
    }catch(e){console.error(e);}
  }
  const ll=L.latLng(lat,lon);
  const m=L.marker(ll,{icon:pinIcon}).addTo(muniLayer);
  m.bindTooltip(nombre,{permanent:true,direction:'top',offset:[0,-10],className:'muni-etiq'});
  const tipo=MUNI_TIPOS[r.type]||r.type||'';
  m.bindPopup(`<div style="font-weight:700;color:#12305e;margin-bottom:4px">🏘️ ${esc(nombre)}</div>`+
    (tipo?`<div style="font-size:12px;color:#5a655f;margin-bottom:4px">${esc(tipo)}</div>`:'')+
    `<div style="font-size:12px">${esc(r.display_name||'')}</div>`+
    `<div style="text-align:right;margin-top:7px"><button class="ir-ruta" style="background:#1565c0;color:#fff;border:none;border-radius:6px;padding:5px 10px;font-size:12px;cursor:pointer">🧭 Ruta hasta aquí</button></div>`,{maxWidth:300});
  m.on('popupopen',ev=>{const b=ev.popup.getElement().querySelector('.ir-ruta');if(b)b.onclick=()=>crearRutaHacia(ll,nombre);});

  /* Rectángulo del término si no hubo contorno: [minLat,maxLat,minLon,maxLon] */
  if(!limites&&r.boundingbox){
    const bb=r.boundingbox.map(Number);
    if(bb.length===4&&bb.every(n=>isFinite(n)))limites=L.latLngBounds([bb[0],bb[2]],[bb[1],bb[3]]);
  }
  seguir=false;btnRecentrar.classList.remove('activo');
  if(limites)map.fitBounds(limites,{padding:[40,40],maxZoom:15});
  else map.setView(ll,13);
  muniLimpiar.style.display='';
  cerrarPanel();
  aviso('🎯 '+nombre,4500);
}

function muniFiltra(lista){
  const buenos=lista.filter(r=>MUNI_TIPOS[r.type]);
  if(!buenos.length)return lista;                       // sin nada mejor, se muestra todo
  return buenos.sort((a,b)=>(a.type==='administrative'?0:1)-(b.type==='administrative'?0:1));
}
function muniPinta(lista){
  muniRes.innerHTML='';
  lista.forEach(r=>{
    const b=document.createElement('button');
    b.className='muni-b';
    const nombre=(r.name||r.display_name||'').split(',')[0];
    const tipo=MUNI_TIPOS[r.type]||r.type||'';
    const resto=(r.display_name||'').split(',').slice(1,4).join(',').trim();
    b.innerHTML='<b>'+esc(nombre)+'</b>'+(tipo?' <span class="muni-tipo">· '+esc(tipo)+'</span>':'')+
      (resto?'<br><span class="muni-resto">'+esc(resto)+'</span>':'');
    b.onclick=()=>muniIr(r);
    muniRes.appendChild(b);
  });
}
async function muniBuscar(){
  const q=(muniQ.value||'').trim();
  muniRes.innerHTML='';
  if(q.length<3){muniOut.textContent='Escribe al menos 3 letras del nombre.';return;}
  if(muniBuscando)return;
  muniBuscando=true;
  muniOut.textContent='Buscando «'+q+'»…';
  const url='https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&polygon_geojson=1'+
            '&countrycodes=es&accept-language=es&featuretype=settlement&q='+encodeURIComponent(q);
  try{
    const ctrl=new AbortController();
    const to=setTimeout(()=>ctrl.abort(),12000);   // el servidor público a veces tarda
    const resp=await fetch(url,{signal:ctrl.signal,headers:{'Accept':'application/json'}});
    clearTimeout(to);
    const j=await resp.json();
    if(!Array.isArray(j)||!j.length){muniOut.textContent='Sin resultados para «'+q+'».';return;}
    const lista=muniFiltra(j);
    muniOut.textContent=lista.length+(lista.length===1?' resultado:':' resultados:');
    muniPinta(lista);
  }catch(err){
    console.error(err);
    muniOut.textContent=(err&&err.name==='AbortError')
      ? 'El buscador no responde. Inténtalo de nuevo.'
      : 'Sin conexión con el buscador de municipios.';
  }finally{muniBuscando=false;}
}
document.getElementById('btn-muni').addEventListener('click',muniBuscar);
muniQ.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();muniBuscar();}});

/* ===================== 11. RESTAURAR AL ARRANCAR ===================== */
(async function restaurar(){
  try{
    const meta=await idbGet('meta','estado');
    if(meta){if(meta.base&&meta.base!==baseNom)seleccionarBase(meta.base);if(meta.center)map.setView(meta.center,meta.zoom||13);}
    const guardadas=await idbAll('capas');
    if(guardadas&&guardadas.length){guardadas.forEach(c=>añadirCapaGeoJSON(c.geojson,c.nombre,{id:c.id,color:c.color,persistir:false,fit:false}));aviso('Datos restaurados: '+guardadas.length+' capa(s) guardada(s).',4500);}
    else aviso('Importa tus KMZ (☰). Los datos se guardan y siguen aquí al refrescar.',7000);
    // el rutómetro guardado vuelve con su track, y con él las marcas de km
    try{await rutomRestaurar();}catch(e){}
    try{await pkRestaurar();}catch(e){}
  }catch(e){aviso('Importa tus KMZ (☰) para empezar.',6000);}
})();
