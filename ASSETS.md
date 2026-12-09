# Registro de Recursos (ASSETS.md)

Todos los recursos utilizados en este motor RTS son generados proceduralmente por código (CC0 / dominio público) o corresponden a librerías de licencia permisiva. **No se incluye ningún archivo de Blizzard Entertainment ni activos extraídos de terceros.**

## 1. Texturas de Terreno y Generador de Atlas (CC0)
- **Generador procedural de losetas**: `src/terrain/proceduralTextures.ts`
- **Generador de atlas 4×4 / 8×4 sin costuras**: `tools/atlasGenerator.ts`
- **Licencia**: CC0 (Dominio Público — generado por código en el proyecto).
- **Descripción**: Texturas repetibles estilizadas de hierba (`Lgrs`, `Lgrd`), tierra (`Ldrt`, `Ldro`, `Ldrg`), roca (`Lrok`) y plaga (`Blight`), convertidas a atlas de transición 4×4 (512×512) con máscaras de borde orgánico simétricas por arista.

## 2. Texturas CC0 externas opcionales (AmbientCG / PolyHaven / OpenGameArt)
Si deseas reemplazar las texturas procedurales provisionales por texturas CC0 fotográficas o pintadas a mano:
1. Descarga cuadros repetibles (tileable, formato PNG/JPG cuadrado, ej. 512×512) con licencia CC0 desde:
   - AmbientCG: https://ambientcg.com (CC0) — ej. `Ground037` (tierra), `Grass001` (hierba), `Rock020` (roca).
   - Poly Haven: https://polyhaven.com/textures (CC0) — ej. `aerial_grass_rock`, `brown_mud_leaves`.
   - OpenGameArt: https://opengameart.org (filtrando por licencia CC0).
2. Colócalos en `public/assets/tiles/` (`Ldrt.png`, `Lgrs.png`, `Lrok.png`, etc.) y pásalos por `generateAtlasFromTile` en `tools/atlasGenerator.ts` para generar sus atlas 4×4.

## 3. Iconos de Interfaz
- **Lucide React**: https://lucide.dev — Licencia ISC / MIT.
