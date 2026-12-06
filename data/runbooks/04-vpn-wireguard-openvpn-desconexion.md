# Runbook 04: Soporte VPN Corporativa (WireGuard y OpenVPN)

**Categoría:** Redes / Acceso Remoto  
**Nivel de Soporte:** N1 / N2  
**Última actualización:** 2026-11  

## 1. Síntomas Comunes
- El usuario se conecta a la VPN pero no alcanza recursos internos (intranet, GitLab, RDS, SSH).
- WireGuard muestra interfaz activa pero `latest handshake` nunca se actualiza o supera 3 minutos.
- OpenVPN falla con `TLS Error: TLS key negotiation failed` o `AUTH_FAILED`.

## 2. Diagnóstico por Tecnología

### A. WireGuard
En el servidor VPN o cliente Linux:
```bash
sudo wg show
```
Revisar:
1. `latest handshake`: si está vacío o > 180s, el tráfico UDP (por defecto puerto `51820`) está bloqueado por firewall/NAT o la clave pública del peer no coincide.
2. `transfer`: si solo hay `sent` y `0 B received`, el servidor no está respondiendo o la ruta de retorno falla.

### B. OpenVPN
Revisar logs del cliente y servidor:
```bash
sudo journalctl -u openvpn-server@server -n 60 --no-pager
```
- `TLS key negotiation failed`: puerto UDP/TCP `1194` bloqueado o reloj del sistema desincronizado (> 5 min).
- `certificate has expired`: certificado del usuario o CA vencido.

## 3. Procedimiento de Resolución

1. **Verificar fecha y hora (NTP)** si hay errores TLS:
   ```bash
   timedatectl status
   sudo timedatectl set-ntp true
   ```
2. **Validar rutas divididas (Split Tunneling) en el cliente:**
   Confirmar que la subred corporativa (`10.20.0.0/16`) apunta a `wg0` o `tun0`:
   ```bash
   ip route get 10.20.10.5
   ```
3. **Ajustar MTU en clientes con internet móvil o fibra PPPoE:**
   Si la VPN conecta pero las páginas internas cargan a medias o SSH se congela al mostrar texto largo, fijar `MTU = 1360` en el perfil del cliente.
4. **Reemitir credenciales / peer si la clave está revocada:**
   Validar estado del usuario en el directorio corporativo y regenerar el archivo `.conf` / `.ovpn` entregándolo por canal seguro.

## 4. Criterios de Escalamiento
- Escalar a **Seguridad / Redes** si más de 3 usuarios simultáneos reportan caída del concentrador VPN o si `wg show` muestra caída masiva de handshakes.
