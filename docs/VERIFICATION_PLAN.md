# Plan de Verificación Integral — Pusio.26

Este documento define el plan estructurado de verificación de **funcionalidad, interactividad, manejo de estados, rendimiento y usabilidad (escritorio y móvil)** para **Pusio.26** (`/home/titorvc/Pusio.26`), cubriendo:
- **Frontend**: React 18 + Vite (`/home/titorvc/Pusio.26/frontend`)
- **Backend**: FastAPI + `MemoryRepository` / Supabase `PostgresRepository` (`/home/titorvc/Pusio.26/backend`)
- **Entorno Desplegado**: `https://titorvc.github.io/Pusio.26/` + Render API `https://pusio26-api.onrender.com`

---

## 1. Matriz de Entornos y Alcance de Ejecución

| Entorno | Configuración | Objetivo de Verificación | Restricciones / Aislamiento |
|---|---|---|---|
| **Local Memory (`STORAGE_BACKEND=memory`)** | FastAPI `127.0.0.1:8000` (copia temporal aislada de `.local_state.json`) + Vite `127.0.0.1:5173/Pusio.26/` + Headless Chromium (`chrome-headless-shell` CDP) | Flujos E2E completos (incluyendo destructivos, quórum `+5`/`-5`, toggles RBAC `member <-> restricted_voter`, concurrencia, timeouts simulados y responsive/táctil). | Sin mutar datos de producción; autenticación CDP mediante sesión HS256 en `localStorage["sb-zrxingfpnczypophqbai-auth-token"]`. |
| **Local Postgres (`STORAGE_BACKEND=postgres`)** | FastAPI `127.0.0.1:8000` conectado a Supabase Postgres (`backend/.env`) + Vite `127.0.0.1:5173/Pusio.26/` | Render autenticado en las 3 vistas y modales, latencia real de `/api/bootstrap` y mutaciones con pool de conexiones, y ciclo CRUD auto-limpiante (`POST -> PATCH -> reload -> DELETE` en `finally`). | Sin dejar datos de prueba residuales en Postgres. |
| **Backend Unit & Parity (`pytest`)** | `.venv/bin/pytest -v` | Integridad RBAC (`admin`, `member`, `restricted_voter`), rate-limiting, concurrencia y paridad de payloads serializados entre `MemoryRepository` y `PostgresRepository`, más `POST /api/activities/suggest-supplies`. | Ejecución determinista en memoria y contratos unitarios. |
| **Desplegado (`GitHub Pages` + `Render`)** | `https://titorvc.github.io/Pusio.26/` + `https://pusio26-api.onrender.com/api/health` | Verificación no destructiva: HTTP 200, URL del bundle (`pusio26-api.onrender.com`), CORS `Access-Control-Allow-Origin`, `db_ok: true`, `LoginGate` sin fugas de `/api/bootstrap`, toggle de tema, errores de consola = 0 y overflow = `0 px` en escritorio y móvil. | Solo lectura (no ejecutar mutaciones destructivas en producción). |

---

## 2. Inventario de Vistas, Modales/Drawers y Controles Interactivos

| Superficie | Archivo Principal | Controles e Interacciones Cubiertas |
|---|---|---|
| **LoginGate** | `frontend/src/components/LoginGate.jsx` | Toggle de tema (`button[aria-label="Cambiar tema"]`), botón Google OAuth (`"Entrar con Google"`), alerta `[role="alert"]` para errores OAuth en URL (`?error_description=`, `?error=`, hash) y errores `401`/`403`, `?logout=1`. |
| **TopBar & MobileBottomNav** | `TopBar.jsx`, `MobileBottomNav.jsx` | Cuenta regresiva a Chelem, clima Open-Meteo (solo autenticado), pestañas `Plan` / `Logística` / `El Grupo` (barra desktop `>=768px` y barra inferior móvil `<768px`), guía (`?`), tema, avatar pill (`ProfileAdminModal`), cerrar sesión. |
| **PlanView (`Itinerario` & `Qué llevar`)** | `frontend/src/components/PlanView.jsx` | Subvistas segmentadas (`Itinerario`, `Qué llevar`), filtros (`Todas`, `Confirmadas`, `En votación`; `Faltan`, `Mis cosas`, `Todo`), estado vacío explícito en filtros sin resultados, votación `+/-` en tarjetas, drag-and-drop entre bloques horarios (`stage0..stage3`), reclamo `"Yo lo llevo"` / `"Lo llevo"`, formulario inline `"Agregar básico"`. |
| **ActivityDrawer** | `frontend/src/components/ActivityDrawer.jsx` | Votación `+/-`, toggle `"Yo me encargo"`, selector `Bloque horario` y `<input type="time">` (debounced + blur/Enter), Hub Juegos de Mesa (agregar, votar, `"Yo lo llevo"` con confirmación al reemplazar dueño, eliminar), CRUD de insumos (reclamar, agregar, editar inline, eliminar con `ConfirmModal`), enlaces `Dinámicas / Reels`, acciones Admin (`Confirmar`, `Desconfirmar`, `Descartar`, `Reactivar`, `Eliminar`). |
| **ProposeModal** | `frontend/src/components/ProposeModal.jsx` | Validación título (`>= 2` caracteres), categoría, bloque, hora aproximada, acordeón de insumos opcionales, botón `"Sugerir insumos"` (`/api/activities/suggest-supplies`), publicación y reset al cerrar. |
| **LogisticsView (`Coches` & `Gastos`)** | `frontend/src/components/LogisticsView.jsx` | Enlaces Google Maps y Waze (`https://`, `_blank`, `noopener noreferrer`), barra global de ocupación, tarjetas de coches (`Subirme`, `Bajarme`, `Lleno`, bloqueo si ya eres conductor), formulario `"Ofrecer o actualizar mi coche"` (protegido contra refrescos en segundo plano), Splitwise (`Registrar gasto`, `community` vs `personal`, balance personal, transferencias, `Copiar`, desgloses colapsables, eliminar gasto con `ConfirmModal`). |
| **GroupView (`Asistencia` & `Concurso Pus.io`)** | `frontend/src/components/GroupView.jsx` | CTA `"Confirmar asistencia"`, cuadrícula Bento de integrantes (`PersonProgressRing` + `RobotAvatar` memoizado + título activo + 4 pilares), clic propio -> `ProfileAdminModal`, clic tercero -> `PersonDetailModal`, subvista `Concurso Pus.io` (`Postular/Editar mi Pus.io`, ranking, votación con auto-voto deshabilitado y cambio limpio de voto). |
| **PersonDetailModal** | `frontend/src/components/PersonDetailModal.jsx` | Anillo de progreso, título activo, línea de viaje, 4 pilares, secciones colapsables `"Qué lleva"` y `"Títulos desbloqueados"`, cierre por `X` / backdrop / `Escape`. |
| **ProfileAdminModal** | `frontend/src/components/ProfileAdminModal.jsx` | 3 pestañas (`Mi perfil`, `Global`, `Admin` para admin): acordeón de 48 títulos en 5 rangos + `"Usar automático"`, selector de asistencia, `"Lo que llevo"`, `"Mis pilares"` + selector `aura_color` (`ruby`, swatches + `<input type="color">` debounced), `"A mi cargo"`, KPIs globales, exportación PNG (`summary_image.js` + modal `exportPreview` con `Escape` anidado), toggle de rol 1-clic y `audit_log`. |
| **RobotStudioModal & WelcomeModal** | `RobotStudioModal.jsx`, `WelcomeModal.jsx` | 7 categorías × 20 formas, color primario/secundario + personalizado, botón aleatorio, modo `avatar` y modo `contest`, cierre por `X` / `Escape` / backdrop y persistencia `p26_welcome_seen_v1`. |

---

## 3. Casos de Verificación Detallados (`VP-*`)

### 3.1 Autenticación, Sesión y Gate (`VP-AUTH`)

| ID | Escenario / Control | Pasos e Insumos | Criterios de Aceptación (Pass / Fail) |
|---|---|---|---|
| `VP-AUTH-01` | Render de `LoginGate` y cero fuga de datos | Cargar la app sin sesión en escritorio (`1440x900`) y móvil (`390x844`). | Renderiza `"Pusio.26"`, botón `"Entrar con Google"` y botón de tema; `0` peticiones a `/api/bootstrap`; `0` errores de consola/página; `scrollWidth <= clientWidth`. |
| `VP-AUTH-02` | Toggle de tema y persistencia | Clic en `button[aria-label="Cambiar tema"]` en `LoginGate`, recargar página. | `data-theme` alterna `light <-> dark`; `localStorage.p26_theme` coincide y persiste tras `reload()`. |
| `VP-AUTH-03` | Error de OAuth en login o URL | Simular fallo en `signInWithGoogle()` o navegar con `?error_description=Acceso+denegado+por+Google` (query o hash). | `busy` se restablece (botón habilitado), `[role="alert"]` muestra el mensaje legible de error, sin spinner bloqueado. |
| `VP-AUTH-04` | Validación JWT (401) y whitelist (403) | Cargar sesión con JWT inválido (`401`) y correo no invitado (`403`) en `/api/bootstrap`. | Limpia sesión local sin bloquearse offline (`scope: "local"` + limpieza `sb-*`), vuelve a `LoginGate` con `[role="alert"]` y registra `auth_rejected_not_whitelisted` en `audit_log` (para 403). |
| `VP-AUTH-05` | Limpieza forzada `?logout=1` | Navegar a `?logout=1` con sesión activa y `p26_welcome_seen_v1="1"`. | Elimina claves `sb-*` y `p26_welcome_seen_v1`, limpia `?logout=1` de la URL (`history.replaceState`) y muestra `LoginGate`. |
| `VP-AUTH-06` | Ciclo de vida de `WelcomeModal` | Iniciar sesión sin `p26_welcome_seen_v1`; cerrar por CTA, `Escape`, backdrop y `X`; reabrir desde `?` en `TopBar`. | Se abre automáticamente una vez, cierra con los 4 disparadores, guarda `p26_welcome_seen_v1="1"` y reabre desde `TopBar`. |

### 3.2 Plan e Insumos (`VP-PLAN`)

| ID | Escenario / Control | Pasos e Insumos | Criterios de Aceptación (Pass / Fail) |
|---|---|---|---|
| `VP-PLAN-01` | Subvistas, filtros y estado vacío | Alternar `Itinerario` <-> `Qué llevar`; probar filtros `Todas`/`Confirmadas`/`En votación` y `Faltan`/`Mis cosas`/`Todo`. | Muestra tarjetas/insumos correctos; cuando un filtro (`Confirmadas` o `En votación`) tiene `0` coincidencias, renderiza `.empty-state-card` explícita (no espacio en blanco). |
| `VP-PLAN-02` | Votación de actividades y quórum | Clic en `+` / `-` en tarjeta y en `ActivityDrawer`; alcanzar `+5` netos y `5` en contra. | Actualización optimista `<16 ms` en contadores, ancho de barra, `chromatic_tier` y estado provisional (`confirmed` al llegar a 5 netos si no tiene `auto_confirm_locked`; `cancelled` con 5 en contra); persiste tras recarga. |
| `VP-PLAN-03` | Proponer actividad + insumos (`ProposeModal`) | Abrir modal, validar submit deshabilitado con título `<2` chars, completar datos + 1 insumo (y probar `"Sugerir insumos"`), enviar. | `POST /api/activities` retorna `201`; modal cierra y limpia campos; la nueva actividad aparece en su bloque con voto a favor del autor y persiste tras recarga. |
| `VP-PLAN-04` | `ActivityDrawer`: responsable, horario debounced y Reels | Abrir drawer; alternar `"Yo me encargo"`; cambiar `Bloque horario` y `<input type="time">` 3 veces seguidas (admin/autor vs miembro); verificar enlaces Reels. | `"Yo me encargo"` actualiza optimista `<16 ms`; miembro no autor no ve controles de horario; múltiples cambios en `<input type="time">` se agrupan con debounce (`<= 1` petición `PATCH /schedule` por ráfaga) o al hacer blur/Enter; enlaces Reels usan `https://` + `target="_blank"` + `rel="noopener noreferrer"`. |
| `VP-PLAN-05` | Drag-and-drop en escritorio y tap en móvil | Arrastrar tarjeta editable entre bloques (`stage2 -> stage1`) en escritorio; tocar tarjeta en móvil (`390x844`). | El bloque destino resalta al arrastrar y persiste el nuevo bloque; en móvil tocar la tarjeta abre `ActivityDrawer` sin conflictos. |
| `VP-PLAN-06` | CRUD de insumos y sincronía optimista | Clic en `"Yo lo llevo"` dentro de `ActivityDrawer` y en `Qué llevar`; agregar insumo básico y de actividad; editar nombre/cantidad/personas/`Equipo ($0)`; eliminar con `ConfirmModal`. | `"Yo lo llevo"` actualiza `<16 ms` simultáneamente en `ActivityDrawer`, `Qué llevar` y barra de la tarjeta (`act.supplies` + `bootstrap.supplies` + `chromatic_tier`); se muestran conteo `x/target_qty` y nombres de quienes llevan; edición y borrado persisten. |
| `VP-PLAN-07` | Hub de Juegos de Mesa | Abrir drawer de Juegos de Mesa; agregar juego, intentar duplicado (`409`), votar/quitar voto, `"Yo lo llevo"` (con confirmación si reemplaza dueño), eliminar juego. | Actualización optimista `<16 ms` sobre `metadata.boardGames` (`ownerEmail`/`ownerName`); duplicado muestra toast `409`; borrado no autorizado retorna `403`. |
| `VP-PLAN-08` | Ciclo de vida Admin | Como admin: `Confirmar actividad` -> `Desconfirmar` (`auto_confirm_locked=true`) -> `Descartar` -> `Reactivar` -> `Eliminar`. | Todas las transiciones persisten; `Desconfirmar` evita re-confirmación automática por votos; `Eliminar` borra insumos/votos asociados y cierra el drawer. |

### 3.3 Logística: Coches y Gastos (`VP-LOG`)

| ID | Escenario / Control | Pasos e Insumos | Criterios de Aceptación (Pass / Fail) |
|---|---|---|---|
| `VP-LOG-01` | Vista de Coches y enlaces de ruta | Abrir `Logística -> Coches`; inspeccionar enlaces Google Maps / Waze, barra de ocupación, chips de pasajeros y estado vacío (`cars.length === 0`). | Enlaces con `https://`, `target="_blank"`, `rel="noopener noreferrer"`; `takenSeats/totalSeats` exactos; con `0` coches renderiza `.empty-state-card` (`"Aún no hay coches registrados"`). |
| `VP-LOG-02` | Pasajero de coche | Clic en `Subirme`, cambiar a otro coche, clic en `Bajarme`; validar coche lleno (`Lleno` disabled) y protección si ya eres conductor. | Actualización optimista `<16 ms` (no permite unirse si `myEmail` ya conduce otro coche); `409` si lleno, `400` si conductor; persiste tras recarga. |
| `VP-LOG-03` | Formulario de conductor sin pérdida por refresco | Abrir `"Ofrecer o actualizar mi coche"`, editar vehículo/asientos/zona/hora/notas; disparar refresco `bootstrap` mientras se edita; enviar y probar reducción inválida de cupo. | Los campos editados NO se sobrescriben por refrescos en segundo plano; borrar temporalmente `Asientos` no fuerza `"0"`; bajar `seats < pasajeros` muestra toast `409`; guardado válido persiste. |
| `VP-LOG-04` | Gastos y Splitwise | Cambiar a `Gastos`; validar estado vacío (`expenses.length === 0`); crear gasto `community` y `personal`; copiar liquidación; eliminar gasto con `ConfirmModal`. | Con `0` gastos renderiza `.empty-state-card` (`"Sin gastos reales registrados todavía"`); `community` recalcula `real_per_person_mxn`, `net_balance_mxn` y `transfers`; `personal` no divide cuota; `Copiar` muestra toast; eliminación recalcula Splitwise. |

### 3.4 El Grupo, Concurso y Perfil/Admin (`VP-GRP`, `VP-PROF`)

| ID | Escenario / Control | Pasos e Insumos | Criterios de Aceptación (Pass / Fail) |
|---|---|---|---|
| `VP-GRP-01` | Cuadrícula Bento y `PersonDetailModal` | Verificar render de los integrantes con `PersonProgressRing`, título único y 4 íconos de pilares; abrir tarjeta propia vs tarjeta de tercero. | Tarjeta propia abre `ProfileAdminModal`; tarjeta de tercero abre `PersonDetailModal` con línea de viaje, pilares, insumos y títulos. |
| `VP-GRP-02` | Cambio rápido de asistencia | Clic en `"Confirmar asistencia"` en `GroupView` y cambio `Confirmado`/`Pendiente`/`No voy` en `ProfileAdminModal`. | Actualización optimista `<16 ms`; actualiza insignia, progreso y conteo activo en Splitwise. |
| `VP-GRP-03` | `RobotStudioModal` (Avatar y Concurso) | Abrir desde `ProfileAdminModal` (avatar) y `GroupView -> Concurso Pus.io` (estado vacío con `0` diseños y creación); probar las 7 categorías, color primario/secundario, aleatorio y guardar. | Con `0` postulaciones muestra `.empty-state-card` (`"Sé el primero en postular tu Pus.io"`); avatar conserva `custom_title` y `aura_color`; concurso guarda 1 diseño por persona; cierra en éxito y permanece abierto en error. |
| `VP-GRP-04` | Votación del Concurso Pus.io | Votar por otro diseño, intentar auto-voto, volver a pulsar diseño ya votado, cambiar voto a un 3.er diseño. | Auto-voto deshabilitado en UI y bloqueado con `400` en backend; re-clicar el diseño ya votado NO lo des-vota en UI; cambiar a otro diseño traslada el voto limpiamente. |
| `VP-PROF-01` | Títulos, acordeones y `aura_color` | Abrir acordeón de títulos, equipar título desbloqueado, pulsar `"Usar automático"`, expandir `"Lo que llevo"`, `"Mis pilares"`, `"A mi cargo"`, cambiar `aura_color` (`ruby`) vía swatch y selector `<input type="color">`. | Títulos bloqueados/tomados deshabilitados; equipar y resetear persisten; selector de color nativo guarda de forma confiable sin depender solo de `onBlur`. |
| `VP-PROF-02` | Pestaña `Global` y exportación PNG | Verificar 4 KPIs y lista confirmada en `Global`; ejecutar `"Descargar resumen"` y `"Descargar resumen del grupo"` en escritorio y emulación móvil/WebView. | KPIs coinciden con `bootstrap`; PNG inicia con cabecera `89 50 4E 47`; descarga directa en escritorio y Web Share / modal `exportPreview` en móvil/WebView sin recortes ni errores. |
| `VP-PROF-03` | RBAC Admin y `audit_log` | Como admin, alternar usuario `member <-> restricted_voter` y abrir `audit_log`. Como `restricted_voter`, validar banner, votación permitida (límite 10/min) y bloqueo `403` en escrituras. | Cambio de rol inmediato sin redespliegue; `audit_log` muestra eventos `OK` y `403`; `restricted_voter` ve `.restricted-banner` y toast explicativo al intentar mutar. |

### 3.5 Estados Borde, Rendimiento y Usabilidad (`VP-STATE`, `VP-PERF`, `VP-UX`)

| ID | Categoría | Criterios de Verificación |
|---|---|---|
| `VP-STATE-01` | Timeout / Red lenta / Error y fallo de chunk | Peticiones colgadas en `apiRequest` (incluyendo lectura de cuerpo) abortan limpiamente mediante `AbortController` (`10 s` por defecto), limpian `busy`/`loadingData`, y muestran UI de reintento (`Reintentar` / `Cerrar sesión`) o toast accionable; fallo al importar un chunk diferido (`React.lazy`) es capturado por `ChunkErrorBoundary` con botones `Reintentar` / `Recargar` / `Cerrar` sin pantalla en blanco. |
| `VP-STATE-02` | Concurrencia y condiciones de carrera | Doble clic rápido / ráfagas concurrentes en voto, reclamo de insumo, asiento de coche y voto de concurso: `0` errores HTTP `500` (`UniqueViolation` o mutación concurrente de diccionarios); `mutationSeqRef` impide que rollbacks o refrescos viejos sobrescriban mutaciones optimistas más recientes. |
| `VP-STATE-03` | Bloqueo de scroll y apilamiento de modales | Secuencias `ActivityDrawer -> ConfirmModal -> cerrar` y `ProfileAdminModal -> exportPreview -> cerrar`: `Escape` cierra únicamente el overlay superior (`exportPreview` sin cerrar `ProfileAdminModal`); `document.body.style.overflow` se restaura exactamente al cerrar todos los overlays. |
| `VP-PERF-01` | Bundle y carga inicial | `npm run build` (`vite build`) finaliza con `0` errores, modales/vistas secundarios divididos con `React.lazy` + `manualChunks`, todos los chunks JS `< 500 kB` (sin advertencias de tamaño de Vite), `DCL < 1500 ms` local y `0` assets fallidos. |
| `VP-PERF-02` | Latencia de interacción y DB | Pintado optimista en DOM `< 16 ms` (apoyado en `React.memo` de `RobotAvatar`); `PostgresRepository` usa pool de conexiones reutilizando 1 préstamo por petición (`require_auth` -> acción -> `log_audit`) en lugar de múltiples handshakes TCP+TLS; latencia API local en memoria `p95 < 50 ms` (`max < 100 ms`). |
| `VP-UX-01` | Viewports responsivos | Verificado en `360x800`, `390x844` (Móvil), `768x1024` (Tablet) y `1440x900` (Escritorio) en temas `light` y `dark` a través de `LoginGate` + las 3 pestañas + modales/drawers: `scrollWidth - clientWidth <= 1 px`, sin textos recortados ni cabeceras solapadas. |
| `VP-UX-02` | Usabilidad táctil y teclado | Controles interactivos en móvil (`390x844` y `pointer: coarse`) cumplen altura táctil mínima (`>= 36 px`, `40 px` en botones de icono/segmentados bajo `pointer: coarse`), sin acciones exclusivas de hover, cierre con `Escape`, `:focus-visible` visible y contraste legible en ambos temas. |

---

## 4. Comandos Canónicos de Ejecución

```bash
# 1. Pruebas unitarias y de integración Backend (desde backend/)
cd /home/titorvc/Pusio.26/backend && .venv/bin/pytest -v

# 2. Compilación de producción Frontend (verificar 0 errores y chunks < 500 kB)
cd /home/titorvc/Pusio.26/frontend && npm run build

# 3. Pruebas unitarias Frontend (exportación PNG + reductores optimistas)
cd /home/titorvc/Pusio.26 && node frontend/tests/mobile_ux_tester.mjs

# 4. Verificador de consistencia pre-despliegue
cd /home/titorvc/Pusio.26/backend && .venv/bin/python scripts/verify_predeploy.py

# 5. Verificación integral E2E Headless Chrome CDP (memory + postgres + responsive + perf)
cd /home/titorvc/Pusio.26 && node frontend/tests/e2e_verification.mjs

# 6. Verificación de entorno desplegado (no destructiva)
curl -sSfI https://titorvc.github.io/Pusio.26/
curl -sSf https://pusio26-api.onrender.com/api/health
cd /home/titorvc/Pusio.26 && node frontend/tests/qa_pusio26.mjs https://titorvc.github.io/Pusio.26/
```
