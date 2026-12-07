# Terra Viva — Mundo Abierto 3D

Juego de exploración 3D en mundo abierto construido con **Next.js**, **Three.js** y **Rapier3D** (físicas WASM).

## Desplegar en GitHub Pages

Este proyecto está configurado con `output: "export"` y un workflow automático en `.github/workflows/pages.yml`:

1. Sube esta carpeta a un repositorio en GitHub (rama `main`):
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Terra Viva 3D"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
   git push -u origin main
   ```
2. En GitHub, ve a **Settings → Pages → Build and deployment → Source** y selecciona **GitHub Actions**.
3. El workflow compilará `out/` automáticamente (ajustando `basePath` al nombre de tu repositorio) y publicará el juego en `https://TU_USUARIO.github.io/TU_REPO/`.

> **Nota**: También se incluye la carpeta precompilada `out/` (para despliegue en raíz `/` si prefieres subir archivos estáticos manualmente).

## Desarrollo local

```bash
npm install
npm run dev
```
