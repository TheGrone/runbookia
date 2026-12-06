# RunbookAI — Base de Conocimiento Inteligente para Soporte TI (RAG Local)

**RunbookAI** es un sistema RAG (*Retrieval-Augmented Generation*) 100% Open Source diseñado para mesas de ayuda TI (N1/N2/N3). Permite indexar manuales operativos en **PDF o Markdown** mediante un pipeline ETL en Python, generar embeddings locales con **Ollama**, almacenarlos en **SQLite (`sqlite-vec`)** o **PostgreSQL (`pgvector`)** y consultar procedimientos técnicos en lenguaje natural recibiendo los pasos exactos con citas al manual fuente.

Incluye un **Modo Demo precargado** en el frontend React + TypeScript con **5 runbooks reales de soporte Linux, Redes, VPN y Escalamiento P1–P4**, ideal para desplegar online en **GitHub Pages** o **Cloudflare Pages** sin depender de una GPU local.

---

## Arquitectura

```text
  Manual (.pdf / .md / .txt)
         │
         ▼
  [1] Pipeline ETL (Python) ──► Limpieza, normalización y chunking por sección
         │
         ▼
  [2] Ollama (/api/embed)   ──► nomic-embed-text (vectores locales)
         │
         ▼
  [3] Vector Store          ──► SQLite (sqlite-vec) o PostgreSQL (pgvector)
         │
         ▼
  [4] Consulta RAG (FastAPI)──► Top-K similitud coseno + llama3.2 + Citas
```

---

## Stack Tecnológico

- **Backend & ETL:** Python 3.12, FastAPI, `pypdf`, `httpx`, `pydantic-settings`
- **IA Local:** Ollama (`llama3.2` para generación + `nomic-embed-text` para embeddings)
- **Base Vectorial:** SQLite (`sqlite-vec`) por defecto o PostgreSQL (`pgvector`)
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons
- **Infraestructura & CI/CD:** Docker, Docker Compose, GitHub Actions (GitHub Pages)

---

## Ejecución Local Completa (Docker + Ollama)

1. **Levantar servicios:**
   ```bash
   docker compose up -d --build
   ```
   *(Para usar PostgreSQL + `pgvector` en lugar de SQLite, inicia también el perfil postgres: `docker compose --profile postgres up -d --build` y define `VECTOR_BACKEND=postgres`.)*

2. **Descargar los modelos locales en Ollama:**
   ```bash
   docker exec -it runbookai-ollama ollama pull nomic-embed-text
   docker exec -it runbookai-ollama ollama pull llama3.2
   ```

3. **Abrir la aplicación:**
   - Frontend: `http://localhost:8080` (cambia el selector superior a **Motor Local (Ollama)** y presiona **Cargar 5 Runbooks Base**).
   - API Docs (Swagger): `http://localhost:8000/docs`

---

## Desarrollo Local sin Docker (Frontend + Backend)

### Backend (Python)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # En Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Ejecutar tests unitarios (ETL, Vector Store y API con mock de Ollama):
```bash
cd backend
pytest
```

### Frontend (React + TypeScript)
```bash
cd frontend
npm install
npm run dev
```
Disponible en `http://localhost:5173` (funciona inmediatamente en **Modo Demo**, o conectado a `http://localhost:8000` en **Motor Local**).

---

## Despliegue de Portafolio (Modo Demo Online)

### Opción A: GitHub Pages (Automático)
El repositorio incluye [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml).
1. Sube el proyecto a GitHub en la rama `main`.
2. En **Settings → Pages**, selecciona **Source: GitHub Actions**.
3. Cada `push` a `main` compilará `frontend/dist` y lo publicará automáticamente.

### Opción B: Cloudflare Pages
1. Conecta el repositorio en **Cloudflare Pages**.
2. Configura:
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`

---

## Runbooks Incluidos (`data/runbooks/`)

1. `01-linux-servicio-caido-systemd.md` — Servicios caídos (`systemctl`, `journalctl`, OOM Killer, puertos)
2. `02-redes-troubleshooting-dns-latencia.md` — DNS, latencia y pérdida de paquetes (`dig`, `mtr`, `ss`, MTU)
3. `03-linux-disco-lleno-inodos.md` — Disco al 100%, inodos agotados y archivos `(deleted)` abiertos (`lsof +L1`)
4. `04-vpn-wireguard-openvpn-desconexion.md` — WireGuard / OpenVPN (`wg show`, TLS, Split Tunneling, MTU)
5. `05-protocolo-escalamiento-incidentes-p1-p4.md` — Matriz de severidad P1–P4, SLA y Post-Mortem
