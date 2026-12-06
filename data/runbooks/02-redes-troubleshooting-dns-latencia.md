# Runbook 02: Troubleshooting de Red, DNS, Latencia y Pérdida de Paquetes

**Categoría:** Redes / Conectividad  
**Nivel de Soporte:** N1 / N2  
**Última actualización:** 2026-11  

## 1. Síntomas Comunes
- Usuarios reportan "el sistema está muy lento" o errores `ERR_NAME_NOT_RESOLVED`.
- Timeouts intermitentes entre microservicios o hacia APIs externas.
- Fallos de conexión SSH o RDP hacia servidores internos.

## 2. Diagnóstico Paso a Paso

### Paso 1: Aislar si el problema es DNS o conectividad IP
Probar resolución de nombres y conectividad directa por IP:
```bash
dig +short <dominio-interno>
dig @1.1.1.1 +short <dominio-externo>
cat /etc/resolv.conf
```
Si `ping <IP>` responde pero `ping <dominio>` falla, el incidente es exclusivamente de **DNS**.

### Paso 2: Medir latencia y pérdida de paquetes por salto
Usar `mtr` (My Traceroute) durante al menos 20 ciclos:
```bash
mtr -r -c 20 -n <IP-destino>
```
- Pérdida > 2% sostenida desde un salto intermedio hasta el final indica congestión o enlace degradado.
- Pérdida solo en un salto intermedio con 0% en el destino final suele ser rate-limiting ICMP (no es falla real).

### Paso 3: Verificar interfaz de red, rutas y firewall local
```bash
ip -br addr
ip route show
sudo nft list ruleset | head -n 40
```

## 3. Acciones de Mitigación

1. **Si falla la resolución DNS local (`systemd-resolved`):**
   ```bash
   resolvectl status
   sudo resolvectl flush-caches
   sudo systemctl restart systemd-resolved
   ```
2. **Si hay saturación de conexiones en estado `TIME_WAIT` o `SYN_RECV`:**
   ```bash
   ss -s
   ss -tan state syn-recv | wc -l
   ```
3. **Si el MTU causa fragmentación en túneles o VLAN:**
   Probar ping sin fragmentación:
   ```bash
   ping -M do -s 1472 -c 4 <IP-destino>
   ```
   Si falla con `Message too long`, reducir MTU temporalmente a `1400` o `1380` en la interfaz afectada.

## 4. Criterios de Escalamiento
- Escalar a **Ingeniería de Redes** si `mtr` confirma pérdida de paquetes en el gateway core o firewall perimetral.
- Incluir IP origen, IP destino, hora exacta UTC y salida completa de `mtr -r -c 20 -n`.
