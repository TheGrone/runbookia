export interface DemoRunbookSource {
  id: string;
  filename: string;
  title: string;
  content: string;
}

export const QUICK_QUERIES: string[] = [
  "El servidor web devuelve 502 Bad Gateway y systemd muestra failed",
  "El disco marca 100% en df -h pero du no muestra archivos grandes",
  "Usuarios se conectan a WireGuard pero no alcanzan la intranet",
  "Cómo diagnosticar si una falla es de DNS o pérdida de paquetes con mtr",
  "¿Cuál es el SLA y flujo de comunicación para un incidente crítico P1?",
];

export const DEMO_RUNBOOKS: DemoRunbookSource[] = [
  {
    id: "demo-rb-01",
    filename: "01-linux-servicio-caido-systemd.md",
    title: "Runbook 01: Diagnóstico y Recuperación de Servicios Caídos en Linux (systemd)",
    content: `# Runbook 01: Diagnóstico y Recuperación de Servicios Caídos en Linux (systemd)

**Categoría:** Linux / Infraestructura  
**Nivel de Soporte:** N1 / N2  

## 1. Síntomas Comunes
- El usuario reporta error \`502 Bad Gateway\` o \`503 Service Unavailable\` en aplicaciones web (Nginx, Gunicorn, Node.js, FastAPI).
- Alertas de monitoreo indican puerto TCP cerrado o timeout en healthcheck.
- \`systemctl status <servicio>\` muestra estado \`failed\` o \`activating (auto-restart)\`.

## 2. Diagnóstico Inicial (Primeros 3 minutos)

### Paso 1: Verificar el estado del servicio y últimas líneas de log
\`\`\`bash
sudo systemctl status <nombre-servicio> --no-pager -l
sudo journalctl -u <nombre-servicio> -n 80 --no-pager
\`\`\`
Buscar códigos de salida (\`status=1/FAILURE\`, \`status=137/KILL\`, \`code=exited\`).

### Paso 2: Revisar si fue terminado por falta de memoria (OOM Killer)
Si el código de salida es \`137\` o \`SIGKILL\`:
\`\`\`bash
sudo dmesg -T | grep -i -E "oom|killed process"
free -h
\`\`\`

### Paso 3: Verificar conflictos de puertos o permisos
\`\`\`bash
sudo ss -tulpn | grep :<puerto>
ls -la /var/log/<nombre-servicio> /run/<nombre-servicio>
\`\`\`

## 3. Procedimiento de Resolución
1. **Validar configuración antes de reiniciar:**
   \`\`\`bash
   sudo nginx -t
   sudo systemd-analyze verify /etc/systemd/system/<nombre-servicio>.service
   \`\`\`
2. **Liberar proceso huérfano** (si \`ss\` muestra un PID zombie ocupando el puerto):
   \`\`\`bash
   sudo kill -TERM <PID>
   sleep 3
   \`\`\`
3. **Reiniciar el servicio y confirmar estabilidad:**
   \`\`\`bash
   sudo systemctl daemon-reload
   sudo systemctl restart <nombre-servicio>
   sleep 10
   sudo systemctl is-active <nombre-servicio>
   \`\`\`
4. **Validar endpoint de salud local:**
   \`\`\`bash
   curl -fsS http://127.0.0.1:<puerto>/health
   \`\`\`

## 4. Criterios de Escalamiento
- Escalar a **N3 / SRE** si el servicio vuelve a caer en menos de 15 minutos por OOM Killer o corrupción de archivos de estado.`,
  },
  {
    id: "demo-rb-02",
    filename: "02-redes-troubleshooting-dns-latencia.md",
    title: "Runbook 02: Troubleshooting de Red, DNS, Latencia y Pérdida de Paquetes",
    content: `# Runbook 02: Troubleshooting de Red, DNS, Latencia y Pérdida de Paquetes

**Categoría:** Redes / Conectividad  
**Nivel de Soporte:** N1 / N2  

## 1. Síntomas Comunes
- Usuarios reportan "el sistema está muy lento" o errores \`ERR_NAME_NOT_RESOLVED\`.
- Timeouts intermitentes entre microservicios o hacia APIs externas.

## 2. Diagnóstico Paso a Paso

### Paso 1: Aislar si el problema es DNS o conectividad IP
\`\`\`bash
dig +short <dominio-interno>
dig @1.1.1.1 +short <dominio-externo>
cat /etc/resolv.conf
\`\`\`
Si \`ping <IP>\` responde pero \`ping <dominio>\` falla, el incidente es exclusivamente de **DNS**.

### Paso 2: Medir latencia y pérdida de paquetes por salto
Usar \`mtr\` durante al menos 20 ciclos:
\`\`\`bash
mtr -r -c 20 -n <IP-destino>
\`\`\`
- Pérdida > 2% sostenida desde un salto intermedio hasta el final indica congestión o enlace degradado.
- Pérdida solo en un salto intermedio con 0% en el destino final suele ser rate-limiting ICMP.

### Paso 3: Verificar interfaz de red, rutas y firewall local
\`\`\`bash
ip -br addr
ip route show
sudo nft list ruleset | head -n 40
\`\`\`

## 3. Acciones de Mitigación
1. **Si falla la resolución DNS local (\`systemd-resolved\`):**
   \`\`\`bash
   resolvectl status
   sudo resolvectl flush-caches
   sudo systemctl restart systemd-resolved
   \`\`\`
2. **Si el MTU causa fragmentación en túneles o VLAN:**
   \`\`\`bash
   ping -M do -s 1472 -c 4 <IP-destino>
   \`\`\`
   Si falla con \`Message too long\`, reducir MTU temporalmente a \`1400\` o \`1380\`.

## 4. Criterios de Escalamiento
- Escalar a **Ingeniería de Redes** si \`mtr\` confirma pérdida de paquetes en el gateway core o firewall perimetral.`,
  },
  {
    id: "demo-rb-03",
    filename: "03-linux-disco-lleno-inodos.md",
    title: "Runbook 03: Resolución de Disco Lleno (100% Disk Usage) e Inodos Agotados",
    content: `# Runbook 03: Resolución de Disco Lleno (100% Disk Usage) e Inodos Agotados

**Categoría:** Linux / Almacenamiento  
**Nivel de Soporte:** N1 / N2  

## 1. Síntomas Comunes
- Errores \`No space left on device\` al escribir logs o ejecutar consultas en base de datos.
- Caso crítico: \`df -h\` muestra espacio libre disponible, pero la aplicación sigue fallando (inodos agotados).

## 2. Diagnóstico Rápido

### Paso 1: Verificar espacio en disco e inodos
\`\`\`bash
df -hT
df -ih
\`\`\`
- Si \`Use%\` en \`df -hT\` es \`100%\`: hay saturación de bloques.
- Si \`IUse%\` en \`df -ih\` es \`100%\`: hay millones de archivos pequeños agotando inodos.

### Paso 2: Localizar directorios más pesados
\`\`\`bash
sudo du -xhd 1 /var | sort -hr | head -n 15
sudo find /var/log -type f -size +100M -exec ls -lh {} +
\`\`\`

### Paso 3: Detectar archivos borrados que siguen abiertos por un proceso
Cuando \`df -h\` marca 100% pero \`du -sh\` suma mucho menos, un proceso mantiene abierto un archivo eliminado:
\`\`\`bash
sudo lsof +L1 | grep deleted
\`\`\`

## 3. Procedimiento de Limpieza Segura
1. **Limpiar logs antiguos de systemd journal:**
   \`\`\`bash
   sudo journalctl --vacuum-time=7d --vacuum-size=500M
   \`\`\`
2. **Truncar un log activo SIN borrarlo:**
   \`\`\`bash
   sudo truncate -s 0 /var/log/<app>/error.log
   \`\`\`
3. **Liberar archivos \`(deleted)\` detectados con \`lsof +L1\`:**
   Reiniciar de forma controlada el servicio dueño del PID:
   \`\`\`bash
   sudo systemctl reload-or-restart <servicio>
   \`\`\`
4. **Limpiar caché de paquetes y contenedores huérfanos:**
   \`\`\`bash
   sudo apt-get clean
   docker image prune -f
   \`\`\``,
  },
  {
    id: "demo-rb-04",
    filename: "04-vpn-wireguard-openvpn-desconexion.md",
    title: "Runbook 04: Soporte VPN Corporativa (WireGuard y OpenVPN)",
    content: `# Runbook 04: Soporte VPN Corporativa (WireGuard y OpenVPN)

**Categoría:** Redes / Acceso Remoto  
**Nivel de Soporte:** N1 / N2  

## 1. Síntomas Comunes
- El usuario se conecta a la VPN pero no alcanza recursos internos (intranet, GitLab, RDS, SSH).
- WireGuard muestra interfaz activa pero \`latest handshake\` nunca se actualiza o supera 3 minutos.
- OpenVPN falla con \`TLS Error: TLS key negotiation failed\` o \`AUTH_FAILED\`.

## 2. Diagnóstico por Tecnología

### A. WireGuard
\`\`\`bash
sudo wg show
\`\`\`
- \`latest handshake\` vacío o > 180s: puerto UDP \`51820\` bloqueado por firewall/NAT o clave pública no coincide.
- \`transfer\`: si solo hay \`sent\` y \`0 B received\`, la ruta de retorno falla.

### B. OpenVPN
\`\`\`bash
sudo journalctl -u openvpn-server@server -n 60 --no-pager
\`\`\`
- \`TLS key negotiation failed\`: puerto UDP/TCP \`1194\` bloqueado o reloj desincronizado (> 5 min).

## 3. Procedimiento de Resolución
1. **Verificar fecha y hora (NTP)** si hay errores TLS:
   \`\`\`bash
   timedatectl status
   sudo timedatectl set-ntp true
   \`\`\`
2. **Validar rutas divididas (Split Tunneling) en el cliente:**
   \`\`\`bash
   ip route get 10.20.10.5
   \`\`\`
3. **Ajustar MTU en clientes con internet móvil o fibra PPPoE:**
   Si la VPN conecta pero las páginas internas cargan a medias o SSH se congela, fijar \`MTU = 1360\` en el perfil del cliente.
4. **Reemitir credenciales / peer** si la clave fue revocada.

## 4. Criterios de Escalamiento
- Escalar a **Seguridad / Redes** si más de 3 usuarios simultáneos reportan caída del concentrador VPN.`,
  },
  {
    id: "demo-rb-05",
    filename: "05-protocolo-escalamiento-incidentes-p1-p4.md",
    title: "Runbook 05: Protocolo de Escalamiento de Incidentes TI (P1–P4)",
    content: `# Runbook 05: Protocolo de Escalamiento de Incidentes TI (P1–P4)

**Categoría:** Mesa de Ayuda / Gobernanza ITIL  
**Nivel de Soporte:** N1 / N2 / N3  

## 1. Matriz de Severidad y SLA
- **P1 - Crítico:** Caída total de producción, pagos o red corporativa. Tiempo de respuesta <= 15 min. Actualizaciones cada 30 min. Escalamiento inmediato a Guardia SRE / Gerencia TI.
- **P2 - Alto:** Degradación severa o falla en servicio clave con workaround parcial. Tiempo de respuesta <= 30 min. Actualizaciones cada 1 hora. Escalamiento a los 45 min sin mitigación a N2/N3.
- **P3 - Medio:** Incidente aislado de un usuario o servicio no crítico. Tiempo de respuesta <= 4 horas. Actualizaciones cada 24 horas. Escalamiento a las 8 horas hábiles a N2.
- **P4 - Bajo:** Consulta general o solicitud de acceso estándar. Tiempo de respuesta <= 24 horas.

## 2. Checklist Obligatorio Antes de Escalar a N2 / N3
1. **Resumen del síntoma** y hora exacta de inicio (con zona horaria).
2. **Alcance confirmado**: cuántos usuarios, sedes o servidores están afectados.
3. **Evidencia técnica recolectada**: códigos HTTP (\`502\`, \`504\`, \`403\`) y salida de comandos (\`systemctl status\`, \`mtr\`, \`df -h\`, \`journalctl\`).
4. **Cambios recientes**: despliegues o modificaciones de firewall en las últimas 24 horas.

## 3. Flujo de Comunicación en Incidentes P1 / P2
1. **Abrir canal de incidente**: crear hilo en \`#incidentes-activos\` con formato \`[P1] <Servicio> - <Síntoma>\`.
2. **Designar Incident Commander (IC)**: el primer ingeniero N2/SRE que toma el caso coordina las acciones.
3. **Comunicar estado a stakeholders**: publicar impacto conocido y próxima hora de actualización.
4. **Cierre y Post-Mortem**: dentro de las 48 horas posteriores a resolver un P1, documentar causa raíz (5 Whys) y acciones preventivas.`,
  },
];
