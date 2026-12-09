# Mejoras de rendimiento — Motor de mapas Warcraft III (W3X/W3E)

**Proyecto:** SoulCraftV2 (`C:\Users\User\Desktop\bruno\MIS REPOS\Soulcraft`)
**Área:** Motor de mapas WC3 (`src/terrain/`, `src/mpq/`, `src/render/`, `src/game/maps.ts`, `src/editor/raycast.ts`)
**Estado:** Análisis de código existente. Sin cambios aplicados aún.

---

## Resumen ejecutivo

El motor importa y renderiza mapas `.w3e` / `.w3x` completamente en el navegador. Actualmente el trabajo pesado (parseo binario, generación de texturas procedimentales, construcción de `InstancedMesh`, análisis de acantilados/rampas, raycasting del terreno) se ejecuta de forma síncrona en el hilo principal, sin culling por frustum y con un render loop que se reanuda continuamente. Para mapas medianos/grandes esto se nota como bloqueos de UI y baja tasa de fotogramas.

El informe agrupa las oportunidades por área, con **impacto estimado**, **complejidad de implementación** y una **recomendación mínima** lista para aplicar.

---

## 1. Parsing binario (W3E, W3I, DOO, MPQ) — bloqueo del hilo principal

### Problema
`parseW3E` (`src/terrain/w3e.ts`) recorre el buffer vértice por vértice con `DataView.getUint16/getUint8` en un bucle `for` sobre `widthInVertices * heightInVertices`. Para un mapa de 64×64 tiles son ~4225 vértices; para 128×128 son ~16641. El parseo es síncrono y bloquea el hilo principal. Lo mismo ocurre con `parseDoo` / `parseUnitsDoo` (hasta 200 000 entradas cada uno) y `MpqArchive.load` que itera todas las entradas de la tabla hash.

`BinaryReader` (`src/terrain/w3xParsers.ts`) crea un `TextDecoder` por instancia y usa `bytes.slice()` (copia) en `readBytes`.

### Recomendación mínima
Mover el parseo de mapas grandes a un **Web Worker** para no bloquear la UI, y mantener el hilo principal solo para el ensamblado final de Three.js. En el worker, usar un solo `TextDecoder` compartido y evitar `slice()` innecesario (usar subarray/vista).

**Impacto:** Alta (UI no se congela al importar mapas grandes).
**Complejidad:** Media (requiere límites de comunicación postMessage con Transferable).

---

## 2. Generación de texturas procedimentales — CPU-intensive y bloqueante

### Problema
`generateTilesetAtlases` (`src/terrain/proceduralTextures.ts`) renderiza cada textura píxel a píxel en JavaScript puro (`renderStyledTile` con bucles anidados `size × size`, múltiples llamadas a `tileableNoise` por píxel, `Math.sin`/`Math.pow` en el interior). Para un atlas de 128×128 con 6 texturas + blight son ~1 MB de píxeles procesados en CPU. Se ejecuta en `createInstancedGroundMesh` cada vez que se monta el terreno, y se regenera cuando cambian las texturas (`buildTerrainMeshes` en `TerrainScene.ts`).

Además no hay cacheo persistente entre sesiones: las texturas se regeneran desde cero en cada recarga.

### Recomendación mínima
1. Cachear las texturas generadas en `IndexedDB` (o `Cache API`) keyed por `[textureIds, tileSize, extended8x4]` para evitar regenerarlas al recargar.
2. Mover la generación al mismo Web Worker del punto 1, o al menos ejecutarla fuera del frame de render (requestIdleCallback).
3. Opcional: reducir `tileResolution` por defecto (actualmente 128 para ≤16 texturas, 64 para >16) en dispositivos de bajo rendimiento.

**Impacto:** Alta (menos bloqueo al cargar el mapa y al cambiar texturas).
**Complejidad:** Media (IndexedDB + worker).

---

## 3. Construcción de geometría InstancedMesh (suelo, acantilados, agua)

### Problema
`buildGroundInstanceBatch` (`src/terrain/blend.ts`) y `buildWaterInstanceBatch` (`src/terrain/water.ts`) recorren todo el grid de tiles en CPU y construyen `Float32Array` de tamaño `maxTiles * N`. Para un mapa 128×128 son ~16 384 tiles, con múltiples arrays de 4 float por tile. Luego `createInstancedGroundMesh` sube esos buffers a la GPU como `InstancedBufferAttribute`.

`buildTerrainMeshes` (`src/render/TerrainScene.ts`) reconstruye **todo** el suelo, acantilados y agua cada vez que cambia el mapa o se edita el terreno (`refreshTerrainGeometry`). No hay culling: `mesh.frustumCulled = false` tanto en suelo como en agua, por lo que Three.js envía todas las instancias al GPU aunque estén fuera de pantalla.

### Recomendación mínima
1. **Activar frustum culling** (`mesh.frustumCulled = true`) y proporcionar un `boundingSphere` / `boundingBox` razonable al `InstancedMesh`, o al menos dividir el terreno en chunks (por ejemplo 16×16 tiles) cada uno con su propio `InstancedMesh` y culling individual.
2. **Rebuild incremental:** en lugar de reconstruir toda la geometría al editar un vértice, actualizar solo las instancias afectadas mediante `mesh.setMatrixAt` / `setAttributeAt` sobre los `InstancedBufferAttribute` existentes.
3. Reusar buffers `Float32Array` entre reconstrucciones (pool) para reducir presión del GC.

**Impacto:** Muy Alta (menos draw calls y menos trabajo de CPU por frame).
**Complejidad:** Alta (chunking + culling).

---

## 4. Análisis de acantilados y rampas (`analyzeCliffsAndRamps`)

### Problema
`src/terrain/cliffs.ts` escanea el grid completo cuatro veces (slopes verticales, flanks verticales, slopes horizontales, flanks horizontales, y finalmente tiles de acantilado 1×1). Cada iteración accede a `map.vertices` mediante `vIdx` y llama a `getTileCorners` (que a su vez indexa 4 vértices). Es O(W × H) con constante elevada, y se ejecuta en cada `buildTerrainMeshes`.

Además `getTileCorners` se llama repetidamente para el mismo tile desde distintos llamantes (`buildGroundInstanceBatch`, `buildWaterInstanceBatch`, `sampleTerrainWorldZ`, `isWorldPositionWalkable`, `analyzeCliffsAndRamps`).

### Recomendación mínima
1. **Unificar la pasada:** recorrer el grid una sola vez y clasificar cada tile (plano / cliff / ramp-slope / ramp-flank) en una estructura intermedia reutilizada por suelo, agua y colisiones.
2. **Cachear resultados por tile** cuando el terreno no haya cambiado (`refreshTerrainGeometry` ya existe; aprovecharlo para no re-analizar acantilados si nada cambió).
3. Pre-calcular `vertexGroundZ` para todos los vértices una sola vez al cargar el mapa (TypedArray `Float32Array` de tamaño `widthInVertices * heightInVertices`) en lugar de calcularlo en vuelo con `getVertexGroundZ` en cada acceso.

**Impacto:** Media-Alta (menos CPU al cargar y al editar terreno).
**Complejidad:** Media.

---

## 5. Picking / Raycasting del terreno en cada movimiento del puntero

### Problema
`updateHoverAtPointer` (`src/render/TerrainScene.ts`) llama a `pickTerrainFromClientXY` → `raycastTerrainMap` en cada evento de puntero. `raycastTerrainMap` hace un DDA 2D sobre tiles y, por tile visitado, prueba dos triángulos con `intersectRayTriangle`. Es puro JS y se ejecuta en el hilo principal. Si el usuario arrastra el ratón sobre el mapa, se dispara repetidamente.

### Recomendación mínima
1. **Debounce / throttle** del picking del hover (ej. máximo 1 vez cada 16–32 ms) cuando el puntero se mueve continuamente.
2. Opcional: acelerar el raycast usando una estructura de culling por tiles (grid espacial con alturas mín/máx por tile para descartar triángulos sin intersección de AABB).

**Impacto:** Media (más fluidez al mover el cursor sobre el terreno).
**Complejidad:** Baja-Media.

---

## 6. Game loop continuo (`requestRender` sin pausa)

### Problema
`TerrainSceneController.requestRender` programa `requestAnimationFrame` en cadena. Cuando hay agua animada, entrada mantenida o el modo `playing`, el loop nunca se detiene. En dispositivos móviles o pestañas en segundo plano esto consume batería y GPU innecesariamente. Además `afterDraw` usa `gl.fenceSync` + `setTimeout(poll, 5)` en software GL, añadiendo latencia.

### Recomendación mínima
1. Detener el loop cuando no haya agua, sin input y no haya animación activa (`hasAnimatedWater`, `hasInputHeld`, `keepSteppingGame` ya se controlan en `done`, pero el `requestRender` inicial se dispara muy seguido).
2. Usar `visibilitychange` / `pagehide` para pausar el render cuando la pestaña está oculta.
3. Reducir `devicePixelRatio` cap en móviles (ya está limitado a 2, pero podría ser 1.5 en móviles de gama baja).

**Impacto:** Media (batería y CPU en reposo).
**Complejidad:** Baja.

---

## 7. Tall grass y placed props — reconstrucción completa por mapa

### Problema
`GameWorldLayer.rebuildMapEntities` y `rebuildMapProps` eliminan y vuelven a crear todas las mallas de props, NPCs, interactables y tall grass al cambiar de mapa. `rebuildTallGrass` genera posiciones con bucles anidados y `sampleTerrainWorldZ` por cada brizna, luego construye un `InstancedMesh` desde cero. No hay reuso de geometría ni culling por frustum en el grupo de props.

### Recomendación mínima
1. Culling por frustum o al menos distancia de cámara para los props y el tall grass (no dibujar lo que está lejos).
2. Reusar el `InstancedMesh` de tall grass actualizando instancias en lugar de reconstruirlo si el mapa de destino es el mismo.

**Impacto:** Media (transiciones entre mapas y entornos con muchos props).
**Complejidad:** Media.

---

## 8. Memoria y presión del GC

### Problema
- `blend.ts` y `water.ts` crean nuevos `Float32Array` de `maxTiles * N` y luego hacen `.subarray()` en cada reconstrucción.
- `raycastTerrainMap` y `getTileCorners` crean objetos temporales (`TileCorners`, arrays de 4 elementos) en el camino caliente.
- `MpqArchive.load` hace `bytes.slice()` de tablas hash/bloque (copias).
- `TextDecoder` por instancia en `BinaryReader`.

### Recomendación mínima
1. Reusar buffers de instancia (`Float32Array` pool) entre reconstrucciones de terreno.
2. Reemplazar `bytes.slice()` por `bytes.subarray()` donde no se necesite copia independiente.
3. Usar un `TextDecoder` compartido (nivel módulo) en `BinaryReader`.

**Impacto:** Baja-Media (menos GC pauses en mapas grandes).
**Complejidad:** Baja.

---

## Matriz de prioridad

| Área | Impacto | Complejidad | Recomendación clave |
|------|---------|-------------|---------------------|
| Parsing en Web Worker | Alta | Media | Mover parseW3E/parseDoo a worker |
| Cache de texturas (IndexedDB) | Alta | Media | No regenerar atlases al recargar |
| Frustum culling + chunking | Muy Alta | Alta | Dividir terreno en chunks con culling |
| Unificar pasada de acantilados | Media-Alta | Media | Una sola pasada O(W*H) |
| Cache de `vertexGroundZ` | Media | Media | TypedArray precalculado |
| Debounce picking | Media | Baja | Throttle en hover del puntero |
| Pausar loop en pestaña oculta | Media | Baja | `visibilitychange` |
| Pool de buffers Float32 | Baja-Media | Baja | Reusar buffers entre rebuilds |

---

## Paso siguiente sugerido (mínimo viable)

Para obtener el mayor beneficio con el menor riesgo, sugiero aplicar en este orden:

1. **Web Worker para parseo de mapas** (`parseW3E`, `parseDoo`, `parseUnitsDoo`, `MpqArchive.load`) — evita bloqueo de UI al importar `.w3x`.
2. **Cache de texturas procedimentales en IndexedDB** — evita regenerar atlases en cada recarga/cambio de textura.
3. **Frustum culling activado** en `InstancedMesh` de suelo y agua (o chunking por bloques de 16×16 tiles) — reduce draw calls y carga de GPU.

Cada cambio debe ir acompañado de su prueba enfocada (`npm test` con `--pool=threads`) y `npm run lint` para mantener los criterios de aceptación del proyecto.

---

*Nota: Los números de tiles y vértices son estimados a partir de `createTerrainMap(32, 32)` usado en los mapas de ejemplo (`pueblo_brisa`, `ruta_1_norte`). Mapas importados `.w3x` de Warcraft III pueden ser de 48×48, 64×64 o 128×128 tiles, donde el impacto de estas mejoras es mucho más evidente.*