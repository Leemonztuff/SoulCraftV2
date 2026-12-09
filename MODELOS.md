# Guía de Modelos 3D (`MODELOS.md`)

Este sistema organiza los modelos de **vegetación**, **props** y **edificios** en **ranuras con nombre** para que puedas sustituir los modelos provisionales por los tuyos sin modificar código fuente.

> **Alcance:** Vegetación, props y edificios usan modelos 3D cargados por ranura. Las **unidades** del mapa (`war3mapUnits.doo` no asignadas a edificios en `objects.json`) permanecen como marcadores de color por jugador.

---

## 1. Estructura de archivos y orden de carga

```text
public/models/
├── objects.json           # Asocia cada código de 4 letras del mapa a una ranura
├── slots.json             # Define categoría, tamaño en casillas, rotación y provisional
├── propios/               # Coloca aquí tus .glb (p. ej. arbol_01.glb, cuartel.glb)
└── provisionales/         # Modelos CC0 incluidos por defecto (.glb)
```

### Orden de carga por ranura

Para cada ranura (por ejemplo `cuartel`), el motor intenta cargar en este orden estricto:

1. **Modelo propio**: `public/models/propios/<ranura>.glb`
2. **Modelo provisional (CC0)**: ruta definida en `provisional` dentro de `slots.json` (por defecto en `public/models/provisionales/`).
3. **Forma low-poly generada por código**: geometría procedural según la `categoria` (`vegetacion`, `prop` o `edificio`).

Si un archivo existe pero falla al cargarse (o falta un archivo provisional configurado), el motor emite un **aviso** en la interfaz (**Modelos 3D**) y en la consola, y pasa automáticamente al siguiente nivel.

---

## 2. Catálogo de ranuras y tamaños (`slots.json`)

> **Escala del terreno:** `1 casilla = 128 × 128` unidades de mundo. El motor centra cada modelo en XY, apoya su base en `Z = 0` y lo escala proporcionalmente al tamaño de la ranura.

### Vegetación (`categoria: "vegetacion"`)

| Ranura | Descripción | Tamaño (casillas) | Rotación | Provisional CC0 | Códigos en `objects.json` |
|---|---|---:|---:|---|---|
| `arbol_01` | Árbol frondoso | `1.15 × 1.15` | `0°` | `models/provisionales/arbol_01.glb` | `LTlt`, `LTbe`, `VTlt`, `XTlt`, `XTbd`, `YTft`, `YTct`, `YTst`, `YTwt`, `RuLt` |
| `arbol_02` | Árbol de bosque alto | `1.25 × 1.25` | `0°` | `models/provisionales/arbol_02.glb` | `ATtr`, `ATtc`, `JTtw`, `JTct` |
| `arbol_03` | Árbol retorcido | `1.15 × 1.15` | `0°` | `models/provisionales/arbol_03.glb` | `CTtr`, `CTtc`, `CTht`, `DTsh`, `GTsh`, `KTtw` |
| `arbol_04` | Árbol de sabana | `1.2 × 1.2` | `0°` | `models/provisionales/arbol_04.glb` | `BTtw`, `BTtc`, `OTtw` |
| `arbol_otono` | Árbol otoñal | `1.15 × 1.15` | `0°` | `models/provisionales/arbol_otono.glb` | `FTtw`, `FTtr` |
| `pino_nevado` | Pino nevado | `1.1 × 1.1` | `0°` | `models/provisionales/pino_nevado.glb` | `ITtw`, `ITtc`, `NTtw`, `NTtc`, `WTst`, `WTtw` |
| `palmera_01` | Palmera tropical | `1.1 × 1.1` | `0°` | `models/provisionales/palmera_01.glb` | `ZTtw`, `ZTtc` |
| `arbusto_01` | Arbusto / Matorral | `0.75 × 0.75` | `0°` | `models/provisionales/arbusto_01.glb` | `LOsh`, `AOsh`, `BOsh`, `COsh`, `FOsh`, `VOsh`, `WOsh`, `YOsh`, `ZOsh`, `LOct`, `AOre`, `ZOre`, `LOfe` |

### Props (`categoria: "prop"`)

| Ranura | Descripción | Tamaño (casillas) | Rotación | Provisional CC0 | Códigos en `objects.json` |
|---|---|---:|---:|---|---|
| `roca_01` | Roca / Peñasco | `0.95 × 0.95` | `0°` | `models/provisionales/roca_01.glb` | `LOrk`, `AOrk`, `BOrk`, `COrk`, `FOrk`, `IOrk`, `NOrk`, `OOrk`, `VOrk`, `WOrk`, `YOrk`, `ZOrk`, `LOrs`, `LOrb` |
| `caja_01` | Caja de suministros | `0.65 × 0.65` | `0°` | `models/provisionales/caja_01.glb` | `LTcr`, `LOcr`, `LTbx` |
| `barril_01` | Barril de madera | `0.55 × 0.55` | `0°` | `models/provisionales/barril_01.glb` | `LTbr`, `LObr` |
| `ruina_01` | Columna / Ruina | `1.1 × 1.1` | `0°` | `models/provisionales/ruina_01.glb` | `LOrp`, `AOru`, `ZOru`, `JOrp`, `YOrp`, `LOsp`, `LOst` |
| `antorcha_01` | Brasero / Antorcha | `0.6 × 0.6` | `0°` | `models/provisionales/antorcha_01.glb` | `LObz`, `LOtz`, `YOlc`, `YOlp`, `IObz` |

### Edificios (`categoria: "edificio"`, compatibles con `TeamColor`)

| Ranura | Descripción | Tamaño (casillas) | Rotación | Provisional CC0 | Códigos en `objects.json` |
|---|---|---:|---:|---|---|
| `ayuntamiento` | Ayuntamiento | `3.5 × 3.5` | `0°` | `models/provisionales/ayuntamiento.glb` | `htow`, `hkee`, `hcas`, `ogre`, `ostr`, `ofrt`, `etol`, `etoa`, `etoe`, `unpl`, `unp1`, `unp2` |
| `cuartel` | Cuartel | `3.0 × 3.0` | `0°` | `models/provisionales/cuartel.glb` | `hbar`, `obar`, `obea`, `osld`, `eaom`, `eaoe`, `eaow`, `usep`, `uslh`, `utod` |
| `casa_01` | Casa / Granja | `2.0 × 2.0` | `0°` | `models/provisionales/casa_01.glb` | `hhou`, `otrb`, `emow` |
| `torre_01` | Torre de vigilancia | `1.5 × 1.5` | `0°` | `models/provisionales/torre_01.glb` | `hwtw`, `hgtw`, `hctw`, `hatw`, `owtw`, `etrp`, `uzig`, `uzg1`, `uzg2` |
| `altar_01` | Altar de héroes | `2.5 × 2.5` | `0°` | `models/provisionales/altar_01.glb` | `halt`, `oalt`, `eate`, `uaod` |
| `herreria_01` | Herrería / Forja | `2.5 × 2.5` | `0°` | `models/provisionales/herreria_01.glb` | `hbla`, `ofor`, `edob`, `ugrv` |
| `aserradero_01` | Aserradero / Taller | `2.5 × 2.5` | `0°` | `models/provisionales/aserradero_01.glb` | `hlum`, `harm`, `hars`, `hgra` |
| `tienda_01` | Mercado / Tienda | `2.5 × 2.5` | `0°` | `models/provisionales/tienda_01.glb` | `hvlt`, `ovln`, `eden`, `utom`, `ntav`, `ngme`, `nmrk`, `ngad`, `ndrk`, `nmer` |
| `mina_oro` | Mina de oro | `3.0 × 3.0` | `0°` | `models/provisionales/mina_oro.glb` | `ngol`, `egol`, `ugol` |
| `fuente_01` | Fuente mágica | `2.2 × 2.2` | `0°` | `models/provisionales/fuente_01.glb` | `nfoh`, `nfom`, `nmoo` |

---

## 3. Cómo reemplazar modelos o añadir nuevas ranuras (sin tocar código)

### Reemplazar un modelo existente
1. Exporta tu modelo como `<ranura>.glb` (por ejemplo `cuartel.glb` o `arbol_01.glb`).
2. Guárdalo dentro de `public/models/propios/`.
3. En la aplicación, pulsa **Modelos 3D → Recargar modelos** (o recarga la página). La ranura cambiará automáticamente al estado **Propio**.

### Añadir un código de mapa o crear una ranura nueva
1. Abre `public/models/slots.json` y añade la nueva ranura (puedes usar un número o `[ancho, largo]` en `tamanoCasillas`):
   ```json
   "molino_01": {
     "etiqueta": "Molino",
     "categoria": "edificio",
     "tamanoCasillas": [3, 2.5],
     "rotacion": 90,
     "provisional": "models/provisionales/casa_01.glb"
   }
   ```
2. Abre `public/models/objects.json` y asocia el código de 4 letras de tu mapa:
   ```json
   "hmil": "molino_01"
   ```
3. Coloca `public/models/propios/molino_01.glb` cuando tengas el modelo definitivo.

---

## 4. Cómo exportar tus modelos desde Blender (`.glb`)

1. **Color de equipo en edificios (`TeamColor`)**:
   - Crea un material llamado exactamente **`TeamColor`** (en el panel *Material Properties* de Blender).
   - Asígnalo a las partes del edificio que deban teñirse con el color del jugador (estandartes, tejados, escudos o bordes).
   - Déjalo con un color base claro/blanco (o rojo neutro) y sin textura difusa opaca encima para que el tinte del jugador se vea fielmente.
2. **Orientación y pivote**:
   - Modela con la orientación estándar de Blender (**Z arriba** en la escena de Blender).
   - No te preocupes si el origen no está exactamente en la base o si las dimensiones están en metros: al exportar con `+Y Up`, el motor centra automáticamente el modelo en XY, apoya su punto más bajo en el suelo (`Z = 0`) y lo escala al tamaño de `tamanoCasillas`.
   - Si tras importarlo mira hacia otro lado, ajusta `rotacion` (en grados: `90`, `-90`, `180`) en `public/models/slots.json` sin reexportar.
3. **Exportación glTF 2.0**:
   - Ve a **File → Export → glTF 2.0 (.glb/.gltf)**.
   - **Format**: `glTF Binary (.glb)`.
   - **Include**: selecciona solo tus mallas visibles (*Selected Objects* si tienes luces/cámaras en la escena).
   - **Transform**: activa **`+Y Up`** (opción por defecto de Blender).
   - **Data → Mesh**: activa **Apply Modifiers** y **UVs / Normals**.
   - **Data → Material**: **Export** (para conservar `TeamColor` y el resto de materiales PBR).
   - **Compresión**: evita Draco externo si no tienes decodificador local; exporta el `.glb` estándar sin compresión Draco.
4. Guarda el archivo en `public/models/propios/<ranura>.glb`.
