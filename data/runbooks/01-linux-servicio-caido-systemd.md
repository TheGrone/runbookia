# Runbook 01: Diagnóstico y Recuperación de Servicios Caídos en Linux (systemd)

**Categoría:** Linux / Infraestructura  
**Nivel de Soporte:** N1 / N2  
**Última actualización:** 2026-11  

## 1. Síntomas Comunes
- El usuario reporta error `502 Bad Gateway` o `503 Service Unavailable` en aplicaciones web (Nginx, Gunicorn, Node.js, FastAPI).
- Alertas de monitoreo indican puerto TCP cerrado o timeout en healthcheck.
- `systemctl status <servicio>` muestra estado `failed` o `activating (auto-restart)`.

## 2. Diagnóstico Inicial (Primeros 3 minutos)

### Paso 1: Verificar el estado del servicio y últimas líneas de log
Ejecutar en el servidor afectado:
```bash
sudo systemctl status <nombre-servicio> --no-pager -l
sudo journalctl -u <nombre-servicio> -n 80 --no-pager
```
Buscar códigos de salida (`status=1/FAILURE`, `status=137/KILL`, `code=exited`).

### Paso 2: Revisar si fue terminado por falta de memoria (OOM Killer)
Si el código de salida es `137` o `SIGKILL`:
```bash
sudo dmesg -T | grep -i -E "oom|killed process"
free -h
```
Si el OOM Killer mató el proceso, documentar el consumo de RAM antes de reiniciar.

### Paso 3: Verificar conflictos de puertos o permisos
Si el error indica `Address already in use` o `Permission denied`:
```bash
sudo ss -tulpn | grep :<puerto>
ls -la /var/log/<nombre-servicio> /run/<nombre-servicio>
```

## 3. Procedimiento de Resolución

1. **Validar configuración antes de reiniciar** (ejemplo Nginx o systemd):
   ```bash
   sudo nginx -t
   sudo systemd-analyze verify /etc/systemd/system/<nombre-servicio>.service
   ```
2. **Liberar proceso huérfano** (solo si `ss` muestra un PID zombie ocupando el puerto):
   ```bash
   sudo kill -TERM <PID>
   sleep 3
   ```
3. **Reiniciar el servicio y confirmar estabilidad** (esperar 10 segundos y verificar que el PID no cambie):
   ```bash
   sudo systemctl daemon-reload
   sudo systemctl restart <nombre-servicio>
   sleep 10
   sudo systemctl is-active <nombre-servicio>
   ```
4. **Validar endpoint de salud local**:
   ```bash
   curl -fsS http://127.0.0.1:<puerto>/health || curl -I http://127.0.0.1:<puerto>
   ```

## 4. Criterios de Escalamiento
- Escalar a **N3 / SRE** si el servicio vuelve a caer en menos de 15 minutos por OOM Killer o corrupción de archivos de estado.
- Adjuntar salida de `journalctl -u <servicio> --since "30 min ago"` en el ticket.
