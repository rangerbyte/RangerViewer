# RangerViewer · iPad

Visor de rutas y señalización para Agentes Medioambientales. Aplicación web instalable en el iPad (y en cualquier navegador moderno), sin servidor ni cuentas: los datos se quedan en el dispositivo.

## Qué hace

- **Importa** tracks KMZ, KML y GPX, y rutómetros en PDF o Excel.
- **Mapas**: IGN Base, topográfico MTN, ortofoto PNOA, Esri, OpenTopoMap y CyclOSM.
- **Sin conexión**: guarda una zona del mapa o importa mapas `.mbtiles` y Mapsforge (`.osm.map` / `.map`).
- **Seguimiento**: GPS, brújula, próxima indicación, distancia al destino y puntos kilométricos.
- **Perfil** de elevación con pendientes, vista 3D y simulador del recorrido.
- **Planificador** en coche, a pie, en bici o en línea recta.
- **Búsqueda** por coordenadas geográficas o UTM (husos 29, 30 y 31) y por municipio.
- Viento, Street View y exportación e importación de itinerarios.

## Publicarla con GitHub Pages

1. En GitHub, **New repository**: nombre `rangerviewer`, visibilidad **Public**, sin README.
2. En el repositorio vacío, **uploading an existing file**. Arrastra **el contenido** de esta carpeta (no la carpeta) y pulsa **Commit changes**. `index.html` debe quedar en la raíz.
3. **Settings → Pages**. En *Source* elige **Deploy from a branch**, rama **main**, carpeta **/ (root)**, y **Save**.
4. En un par de minutos estará en `https://TU-USUARIO.github.io/rangerviewer/`.

## Instalarla en el iPad

Abre esa dirección en **Safari** → **Compartir** → **Añadir a pantalla de inicio**. Ábrela una vez con conexión; a partir de ahí arranca también sin cobertura.

Sin conexión funcionan los tracks y rutómetros guardados y las zonas de mapa descargadas. Necesitan red el viento, Street View, el cálculo de rutas, la altitud y la búsqueda de municipios.

## Actualizarla

Sube los archivos cambiados al repositorio. El iPad descarga la novedad al abrir la app y la muestra en la **siguiente** apertura.

## Probarla en el ordenador

```bash
python3 -m http.server 8765
```

Y abre `http://localhost:8765`. Con doble clic en `index.html` la app se ve, pero no se instala el modo sin conexión.

## Estructura

| Ruta | Contenido |
|---|---|
| `index.html` | Página de la aplicación |
| `js/app.js` | Código de RangerViewer |
| `js/pwa.js`, `sw.js`, `manifest.webmanifest` | Instalación y arranque sin conexión |
| `js/vendor/` | Bibliotecas de terceros |
| `css/app.css`, `css/ipad.css` | Estilos generales y ajustes de iPad |
| `icons/`, `fonts/` | Iconos y tipografías |
| `licencias/` | Licencias de terceros |

## Privacidad

No envía tracks completos ni rutómetros a ningún servidor propio. Al usar funciones en línea, las coordenadas o el texto necesarios se envían al servicio correspondiente (mapas, OSRM, Open-Meteo, Nominatim, Google Maps). **No subas a este repositorio tracks, expedientes ni datos personales**: es público.

## Software y datos de terceros

Leaflet (BSD-2), leaflet-rotate (**GPL-3.0**), Leaflet Routing Machine (ISC), Leaflet.PolylineDecorator (MIT), JSZip (MIT), toGeoJSON (BSD-2), three.js (MIT), Montserrat y Baloo 2 (OFL). Textos completos en `licencias/`.

Cartografía © Instituto Geográfico Nacional, Esri, OpenTopoMap, CyclOSM y colaboradores de OpenStreetMap.
